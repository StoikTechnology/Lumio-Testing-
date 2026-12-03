"""
Regenerate (or check) the frozen engine fixtures in contracts/fixtures/engine from the
Python engines — the only engines since the browser copy was retired.

The fixtures were produced by the v1.0.0 TypeScript engines and are the golden record of
engine behaviour: tests/parity replays every case. They must not change by accident. When
an engine or policy change is *meant* to change results:

    .venv/bin/python scripts/regenerate_fixtures.py            # check: lists every case that would change
    .venv/bin/python scripts/regenerate_fixtures.py --write    # rewrite the changed cases (inputs kept)
    git diff --stat contracts/fixtures                          # review, then commit with the policy change

Only `expect` is recomputed; each case keeps its id, `now` and input state. Stages are
computed the way the original generator did (each from this run's previous stage):
profile → income → business → svcBase → score → scenario/assumptions → lm → assessment
(log without timings) → sections → missing. Matrix cases recompute LM.match(scenario).
contracts/fixtures/payslips.json (LLM service rules parser) and js-semantics.json (a record
of real JavaScript number semantics) are not touched by this script.
"""

from __future__ import annotations

import argparse
import copy
import gzip
import json
import sys
from datetime import datetime
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app.aion.mapping import build_all_sections  # noqa: E402
from app.engine.applicant_profile import build_applicant_profile  # noqa: E402
from app.engine.assess import run_assessment  # noqa: E402
from app.engine.business import assess_business_serviceability, build_business_profile, score_business  # noqa: E402
from app.engine.income_verification import verify_income  # noqa: E402
from app.engine.lender_metrix.adapter import HOUSE, to_scenario  # noqa: E402
from app.engine.lender_metrix.engine import LM  # noqa: E402
from app.engine.pricing.rate_policy import CONTROLS  # noqa: E402
from app.engine.pricing.rate_predictor import score_applicant  # noqa: E402
from app.engine.reference import SCREENS  # noqa: E402
from app.engine.serialize import to_jsonable  # noqa: E402
from app.engine.serviceability import assess_serviceability  # noqa: E402
from app.validation.requirements import missing_for  # noqa: E402
from tests.parity.compare import diff  # noqa: E402

FIXTURES = ROOT.parent.parent / "contracts" / "fixtures" / "engine"


def _match(scenario: dict[str, Any]) -> Any:
    try:
        return LM.match(copy.deepcopy(scenario))
    except Exception as e:  # recorded like the original generator: { error: message }
        return {"error": str(e)}


def journey_expect(state: dict[str, Any], now: datetime) -> dict[str, Any]:
    s = lambda: copy.deepcopy(state)  # noqa: E731 — every stage gets a fresh copy, as the engines may mutate
    profile = build_applicant_profile(s(), now)
    income = verify_income(copy.deepcopy(profile), now)
    biz = build_business_profile(s(), now) if profile["loan"]["isBusiness"] else None
    biz_svc = assess_business_serviceability(copy.deepcopy(biz), profile["loan"], None) if biz else None
    svc_base = biz_svc if biz_svc is not None else assess_serviceability(copy.deepcopy(profile), copy.deepcopy(income), HOUSE, None)
    if biz is not None and biz_svc is not None:
        score = score_business(copy.deepcopy(profile), copy.deepcopy(biz), copy.deepcopy(biz_svc), profile["bureau"]["score"])
    else:
        score = score_applicant(copy.deepcopy(profile), copy.deepcopy(income), copy.deepcopy(svc_base))
    pc = state.get("pricingControls") or {}
    controls = {
        "brokerage": pc.get("brokerage", CONTROLS["brokerage"]["default"]),
        "rateFlex": pc.get("rateFlex", CONTROLS["rateFlex"]["default"]),
    }
    scen = to_scenario(copy.deepcopy(profile), copy.deepcopy(income), copy.deepcopy(svc_base), copy.deepcopy(score), controls,
                       copy.deepcopy(biz), now)  # fmt: skip
    lm = _match(scen["scenario"]) if scen["scenario"].get("product") else None
    assessment = run_assessment(s(), now)
    recorded = {**assessment, "log": [{k: v for k, v in e.items() if k != "ms"} for e in assessment["log"]]}
    a_json = to_jsonable(assessment)
    sections = build_all_sections(s(), copy.deepcopy(a_json), now)
    missing = {sc["id"]: missing_for(sc["id"], s(), copy.deepcopy(a_json), now) for sc in SCREENS}
    return to_jsonable({
        "profile": profile, "income": income, "business": biz, "svcBase": svc_base, "score": score,
        "scenario": scen["scenario"], "assumptions": scen["assumptions"], "lm": lm, "assessment": recorded,
        "sections": sections, "missing": missing,
    })  # fmt: skip


def load(path: Path) -> dict[str, Any]:
    with gzip.open(path, "rt", encoding="utf-8") as f:
        return json.load(f)


def save(path: Path, case: dict[str, Any]) -> None:
    path.write_bytes(gzip.compress(json.dumps(case, ensure_ascii=False, separators=(",", ":")).encode(), compresslevel=9))


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--write", action="store_true", help="rewrite cases whose expected output changed")
    ap.add_argument("--only", help="substring of the case ids to process")
    ap.add_argument("--dir", type=Path, default=FIXTURES, help="fixture directory (default contracts/fixtures/engine)")
    args = ap.parse_args()

    changed: list[str] = []
    total = 0
    for kind in ("journey", "matrix"):
        for path in sorted((args.dir / kind).glob("*.json.gz")):
            if args.only and args.only not in path.name:
                continue
            total += 1
            case = load(path)
            if kind == "journey":
                new = journey_expect(copy.deepcopy(case["state"]), datetime.fromisoformat(case["now"]))
            else:
                new = to_jsonable(_match(case["scenario"]))
            problems = diff(case["expect"], new)
            if not problems:
                continue
            changed.append(f"{kind}/{case['id']}")
            print(f"✕ {kind}/{case['id']}:", *problems[:5], sep="\n    ")
            if args.write:
                save(path, {**case, "expect": new})

    if args.write and changed:
        manifest = args.dir / "MANIFEST.json"
        m = json.loads(manifest.read_text())
        m.update(generatedBy="services/api/scripts/regenerate_fixtures.py", matrixVersion=LM.version, asOf=LM.asOf)
        manifest.write_text(json.dumps(m, indent=2) + "\n")
    verb = "rewritten" if args.write else "would change"
    print(f"{total} cases checked · {len(changed)} {verb}")
    return 1 if changed and not args.write else 0


if __name__ == "__main__":
    sys.exit(main())
