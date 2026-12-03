"""Secrets from AWS Secrets Manager, read once per process (a Lambda cold start).

LUMIO_SECRETS_ARNS lists secret ARNs; each secret is a JSON object whose keys are setting names as they
appear in the environment (DATA_KEYS, DATABASE_URL, ORIGIN_VERIFY_SECRETS, …). Values are put into the
process environment before Settings() reads it, so nothing secret is in the Lambda configuration itself.
A value already set in the environment is never overwritten (local development, tests).
"""

from __future__ import annotations

import json
import logging
import os

log = logging.getLogger("lumio.secrets")
_loaded = False


def read_json(arn: str, region: str | None = None) -> dict:
    """One secret's JSON object (the function's role must be allowed to read exactly this ARN)."""
    import boto3

    client = boto3.client("secretsmanager", region_name=region or os.environ.get("AWS_REGION", "ap-southeast-2"))
    values = json.loads(client.get_secret_value(SecretId=arn)["SecretString"])
    if not isinstance(values, dict):
        raise RuntimeError(f"Secret {arn.rsplit(':', 1)[-1]} must be a JSON object")
    return values


def load_into_environment() -> None:
    global _loaded
    if _loaded:
        return
    _loaded = True
    arns = [a.strip() for a in os.environ.get("LUMIO_SECRETS_ARNS", "").split(",") if a.strip()]
    if not arns:
        return
    for arn in arns:
        values = read_json(arn)
        for key, value in values.items():
            if not isinstance(key, str) or not key.isupper() or value in (None, ""):
                continue
            os.environ.setdefault(key, str(value))
    # Never log values; the names are enough to debug a missing one.
    log.info("loaded settings from %d secret(s)", len(arns))
