"""Response models for every API route — one module per router.

Field names are the camelCase keys the API has always returned (the wire format); the
models only describe and validate it. Large engine payloads (assessments, section data,
journey state) are typed as `dict[str, Any]` and described; their shapes live with the
engines (app/engine; typed for the browser in apps/web/src/types/assessment.ts). contracts/api/openapi.json is
generated from these models (scripts/export_openapi.py), and the web client's
src/integrations/lumio/api.gen.ts is generated from that.
"""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict

# JSON numbers that may be integers or decimals; keeps integers as integers on the wire.
Number = int | float


class Out(BaseModel):
    """Base for response models."""

    model_config = ConfigDict(extra="ignore")
