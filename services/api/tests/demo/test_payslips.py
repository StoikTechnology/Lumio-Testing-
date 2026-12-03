"""Payslips uploaded to the demo are read by the LLM service's own rules parser (no model), so the
journey shows a real extraction of the sample payslips the web app offers."""

from __future__ import annotations

import json
import os
import subprocess
from pathlib import Path

import pytest

from .conftest import auth

ROOT = Path(__file__).resolve().parents[4]
SAMPLES = sorted((ROOT / "apps/web/public/samples").glob("payslip-*.pdf"))
LLM_PYTHON = ROOT / "services/llm/.venv/bin/python"


def test_there_are_sample_payslips():
    assert len(SAMPLES) >= 2


@pytest.mark.asyncio(loop_scope="session")
@pytest.mark.parametrize("sample", SAMPLES, ids=lambda p: p.name)
async def test_sample_payslip_is_extracted(demo, sample):
    r = await demo.post("/v1/applications", json={"loanUse": "personal"})
    app_id, token = r.json()["applicationId"], r.json()["resumeToken"]
    up = await demo.post(
        f"/v1/applications/{app_id}/documents",
        headers=auth(token),
        data={"kind": "payslip", "owner": "primary"},
        files={"file": (sample.name, sample.read_bytes(), "application/pdf")},
    )
    assert up.status_code == 201, up.text
    x = up.json()["extraction"]
    assert x["status"] == "extracted" and x["method"] == "text-parser" and x["llmStatus"] == "off"
    f = x["fields"]
    assert f["employer"] and f["grossThisPeriod"] > 0 and f["frequency"] and f["payDate"]
    # the extraction feeds the engines as verified income
    listed = (await demo.get(f"/v1/applications/{app_id}/documents", headers=auth(token))).json()
    assert listed[0]["extraction"] == x


@pytest.mark.skipif(not LLM_PYTHON.exists(), reason="services/llm virtualenv not installed (make setup)")
@pytest.mark.parametrize("sample", SAMPLES, ids=lambda p: p.name)
def test_extraction_equals_the_llm_service(sample):
    """The same file through the LLM service itself (LLM_PROVIDER=none, its real `extract`)."""
    from app.demo import llm

    script = (
        "import asyncio, json, sys; from app.extract.payslip import extract; "
        "data = open(sys.argv[1], 'rb').read(); "
        "print(json.dumps(asyncio.run(extract(data, sys.argv[2], 'application/pdf', None))))"
    )
    env = {**os.environ, "LLM_PROVIDER": "none", "REDIS_URL": "redis://127.0.0.1:1/0", "ENVIRONMENT": "test"}
    out = subprocess.run([str(LLM_PYTHON), "-c", script, str(sample), sample.name], cwd=ROOT / "services/llm", env=env, capture_output=True, text=True, timeout=120)
    assert out.returncode == 0, out.stderr[-2000:]
    service = json.loads(out.stdout.strip().splitlines()[-1])
    service.pop("cached", None)
    assert llm.extract_payslip(sample.read_bytes(), sample.name, "application/pdf") == service
