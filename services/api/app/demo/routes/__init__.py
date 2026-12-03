"""Demo routes, one module per API router (app/api/v1/*.py). Importing this package registers them all.

Adding a route (docs/DEMO.md): write `@route("METHOD", "/v1/…")` in the module matching the API
router, using the API's exact path template and success status; call the same rules the API route
calls (app/services/*_core / *_rules modules, the engines) on `rt` (app/demo/runtime.py). The request
body is checked against, and the response shaped by, contracts/api/openapi.json automatically.
"""

from . import account, applications, bank, collateral, documents, estimate, parties, reference, staff

__all__ = ["account", "applications", "bank", "collateral", "documents", "estimate", "parties", "reference", "staff"]
