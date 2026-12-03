"""Keep the model SDKs and HTTP clients from logging request bodies.

At DEBUG / INFO the Anthropic and OpenAI SDKs log full request options ("Request options: …"),
which include base64 payslips, prompts and customer facts. The HTTP clients also log request URLs.
Setting these loggers to WARNING once at startup is not enough, for two reasons:

* the SDK's own `setup_logging()` runs when the SDK is imported and sets its logger (and `httpx2`)
  back to DEBUG / INFO if `ANTHROPIC_LOG` / `OPENAI_LOG` is set, and
* records from child loggers (`anthropic._base_client`, …) go to the root handlers. They never pass
  through the parent logger's filters.

So `lock_down_sdk_logging()` imports the SDKs first, so their `setup_logging()` has already run. It then
sets each SDK logger to WARNING and attaches `DropBelowWarning` to every SDK logger and child logger
that exists, and to the root handlers. The filters keep working if something later lowers the levels
again. It is idempotent: `app.main` calls it at startup and `make_provider` calls it after loading a
provider module.

`Settings` also refuses to start in staging / production when `ANTHROPIC_LOG` / `OPENAI_LOG` asks for
debug or info logging, and logs a warning in development / test.
"""

from __future__ import annotations

import contextlib
import importlib
import logging
import os

# Logger name prefixes owned by the model SDKs and their HTTP stacks (anthropic uses httpx2 / httpcore2).
SDK_LOGGERS = ("anthropic", "openai", "httpx", "httpx2", "httpcore", "httpcore2")
# Modules that create those loggers at import time (and run the SDKs' env-driven setup_logging()).
_SDK_MODULES = ("anthropic", "anthropic._base_client", "openai", "openai._base_client", "httpx2", "httpx", "httpcore2", "httpcore")
# SDK env switches that turn on request-body logging (values compared case-insensitively).
SDK_LOG_ENV = {"ANTHROPIC_LOG": ("debug", "info"), "OPENAI_LOG": ("debug", "info")}


def is_sdk_logger(name: str) -> bool:
    return any(name == p or name.startswith(p + ".") for p in SDK_LOGGERS)


class DropBelowWarning(logging.Filter):
    """Drop DEBUG / INFO records from SDK / HTTP-client loggers. Records from other loggers pass."""

    def filter(self, record: logging.LogRecord) -> bool:
        return record.levelno >= logging.WARNING or not is_sdk_logger(record.name)


_FILTER = DropBelowWarning("anika.sdk-lockdown")


def _attach(target: logging.Filterer) -> None:
    if not any(isinstance(f, DropBelowWarning) for f in target.filters):
        target.addFilter(_FILTER)


def lock_down_sdk_logging() -> None:
    for mod in _SDK_MODULES:
        with contextlib.suppress(ImportError):  # optional SDKs may not be installed
            importlib.import_module(mod)
    for prefix in SDK_LOGGERS:
        logger = logging.getLogger(prefix)
        logger.setLevel(logging.WARNING)
        _attach(logger)
    # Child loggers that already exist get the filter too, because a parent's filters don't see their records.
    for name, logger in list(logging.root.manager.loggerDict.items()):
        if isinstance(logger, logging.Logger) and is_sdk_logger(name):
            _attach(logger)
    # As a further safeguard, also filter the service's own root handlers (this covers SDK child loggers
    # created later).
    for handler in logging.getLogger().handlers:
        _attach(handler)


def sdk_log_env_problems() -> list[str]:
    """The SDK logging env vars that are set to a level that would log request bodies."""
    return [f"{var}={os.environ[var]}" for var, bad in SDK_LOG_ENV.items() if os.environ.get(var, "").strip().lower() in bad]
