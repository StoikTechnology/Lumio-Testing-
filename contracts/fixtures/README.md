# Frozen engine fixtures

Golden outputs of the **v1.0.0 assessment engines**, recorded when the engines still ran in
both the browser (TypeScript) and the API (Python). The browser copy has since been retired:
the Python engines in `services/api/app/engine` are the only implementation and these files
are the regression record they are held to. **Nothing regenerates them automatically.**

| File | Consumed by | What it pins |
|---|---|---|
| `engine/journey/*.json.gz` | `services/api/tests/parity/test_engine_parity.py` | 140 journey states (named scenarios + seeded fuzz) → every engine stage: profile, income, business, serviceability, score, matrix scenario, Lender Metrix result, full assessment, Aion sections, missing fields |
| `engine/matrix/*.json.gz` | `services/api/tests/parity/test_matrix_parity.py` | 200 fuzzed Lender Metrix scenarios → `LM.match()` |
| `engine/MANIFEST.json` | — | seed, counts, matrix version, what last wrote the set |
| `payslips.json` | `services/llm/tests/test_rules_parity.py` | 306 synthetic payslip texts → rules-parser extraction |
| `js-semantics.json` | `services/api/tests/parity/test_js_semantics.py` | real JavaScript number semantics (`Math.round`, `toFixed`, `String(n)`, `parseFloat`, `Number`) that `app/engine/js.py` reproduces |

## Changing engine behaviour on purpose

A policy or engine change that is *meant* to move results must update the fixtures in the
same change, deliberately and reviewed:

```bash
cd services/api
.venv/bin/python scripts/regenerate_fixtures.py            # check — lists each case that would change (exit 1)
.venv/bin/python scripts/regenerate_fixtures.py --write    # rewrite only the changed cases' `expect`
git diff --stat ../../contracts/fixtures                    # review every changed case before committing
.venv/bin/python -m pytest tests/parity -q
```

The script keeps each case's id, `now` and input state and recomputes `expect` from the Python
engines (`--only <id-substring>` to limit it). Explain the expected movement in the PR.

`payslips.json` belongs to the LLM service's rules parser (`services/llm/app/extract/rules.py`);
change it only together with that parser. `js-semantics.json` records JavaScript itself and
never needs regenerating unless `js.py` gains a new function to cover.
