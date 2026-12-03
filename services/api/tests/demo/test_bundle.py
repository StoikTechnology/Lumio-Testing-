"""The zip the browser demo loads into Pyodide (scripts/demo_bundle.py) is complete: unpacked on its
own and imported with nothing but the standard library (`python -S`, no site-packages — as in
Pyodide), the runtime answers a journey save, an estimate and a sample payslip upload."""

from __future__ import annotations

import json
import subprocess
import sys
import zipfile
from pathlib import Path

API = Path(__file__).resolve().parents[2]
ROOT = API.parents[1]

PROBE = r"""
import json, sys, zoneinfo
base = sys.argv[1] + "/lumio"
sys.path[:0] = [base + "/services/api", base + "/site-packages"]
zoneinfo.reset_tzpath([base + "/zoneinfo"])
from app.demo.runtime import handle, engine_now
zoneinfo.ZoneInfo("Australia/Sydney")
s, _, b = handle("POST", "/v1/applications", {}, b'{"loanUse": "personal"}')
created = json.loads(b)
auth = {"Authorization": "Bearer " + created["resumeToken"]}
state = {"loanUse": "personal", "loanType": "car", "loanAmount": 30000, "loanTerm": 60}
s1, _, _ = handle("PUT", f"/v1/applications/{created['applicationId']}/journey", auth, json.dumps({"screen": "loanuse", "state": state}))
s2, _, _ = handle("POST", "/v1/estimate", {}, json.dumps({"state": state}))
pdf = open(sys.argv[2], "rb").read()
boundary = "demo"
body = (f"--{boundary}\r\nContent-Disposition: form-data; name=\"kind\"\r\n\r\npayslip\r\n"
        f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"p.pdf\"\r\nContent-Type: application/pdf\r\n\r\n").encode() + pdf + f"\r\n--{boundary}--\r\n".encode()
s3, _, b3 = handle("POST", f"/v1/applications/{created['applicationId']}/documents", {**auth, "Content-Type": f"multipart/form-data; boundary={boundary}"}, body)
print(json.dumps([s, s1, s2, s3, json.loads(b3)["extraction"]["status"], sorted(m.split(".")[0] for m in sys.modules if m.split(".")[0] not in sys.stdlib_module_names)]))
"""


def test_the_bundle_runs_with_only_the_standard_library(tmp_path):
    out = tmp_path / "lumio-python.zip"
    built = subprocess.run([sys.executable, str(API / "scripts/demo_bundle.py"), "--out", str(out)], capture_output=True, text=True, timeout=120)
    assert built.returncode == 0, built.stderr
    with zipfile.ZipFile(out) as z:
        names = z.namelist()
        z.extractall(tmp_path / "x")
    assert "lumio/services/api/app/demo/runtime.py" in names and "lumio/contracts/api/openapi.json" in names
    assert not [n for n in names if "/app/db/" in n or "/app/api/" in n or n.endswith(("journey.py", "config.py", "security.py"))]
    assert out.stat().st_size < 3_000_000
    sample = ROOT / "apps/web/public/samples/payslip-sample-1.pdf"
    run = subprocess.run([sys.executable, "-S", "-c", PROBE, str(tmp_path / "x"), str(sample)], cwd=tmp_path, capture_output=True, text=True, timeout=120)
    assert run.returncode == 0, run.stderr[-3000:]
    s, s1, s2, s3, extraction, third_party = json.loads(run.stdout.strip().splitlines()[-1])
    assert (s, s1, s2, s3, extraction) == (201, 200, 200, 201, "extracted")
    assert {m for m in third_party if not m.startswith("_sysconfigdata")} <= {"app", "pypdf", "__main__"}
