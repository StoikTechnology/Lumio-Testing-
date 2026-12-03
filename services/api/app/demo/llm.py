"""
The Anika LLM service's own code (services/llm), rules-only, for the demo runtime.

The demo has no model: payslips are read by the LLM service's rules parser (the same path the
service takes when no model is configured, `LLM_PROVIDER=none`) and explanations are its
deterministic templates. Both services name their package `app`, so the LLM modules are imported
once in isolation — the API's `app` modules are set aside, the LLM's are imported with stand-ins
for the parts that need settings, Redis or a provider SDK, then they are kept under this module and
the API's `app` modules are put back.

The LLM source tree is found next to this one (services/llm, the repo layout the demo bundle
mirrors) or at $LUMIO_LLM_DIR.
"""

from __future__ import annotations

import importlib
import os
import sys
import types
from collections.abc import Coroutine
from functools import cache
from pathlib import Path
from typing import Any

# The modules the demo uses (the LLM service's import names).
_MODULES = ("app.anika.voice", "app.anika.explain", "app.extract.rules", "app.extract.text", "app.extract.schema", "app.extract.payslip")


def llm_dir() -> Path:
    env = os.environ.get("LUMIO_LLM_DIR")
    if env:
        return Path(env)
    here = Path(__file__).resolve()
    for parent in here.parents:
        if (parent / "llm" / "app" / "extract" / "rules.py").is_file():
            return parent / "llm"
    raise RuntimeError("services/llm not found — set LUMIO_LLM_DIR")


def _stub(name: str, **attrs: Any) -> types.ModuleType:
    m = types.ModuleType(name)
    m.__dict__.update(attrs)
    return m


def _no_settings() -> Any:
    raise RuntimeError("the demo runs the LLM service rules-only (no settings, no model)")


async def _cache_miss(*_: Any, **__: Any) -> None:
    return None


@cache
def modules() -> types.SimpleNamespace:
    """The LLM service modules: voice, explain, rules, text, schema, payslip."""
    root = llm_dir()
    ours = {k: sys.modules.pop(k) for k in list(sys.modules) if k == "app" or k.startswith("app.")}
    sys.path.insert(0, str(root))
    try:
        pkg = importlib.import_module("app")
        stubs = {
            "app.config": _stub("app.config", get_settings=_no_settings),
            "app.cache": _stub("app.cache", get_json=_cache_miss, set_json=_cache_miss),
            # The provider package's __init__ imports the SDK factory; only its Protocol / error types are needed.
            "app.providers": _stub("app.providers", __path__=[str(root / "app" / "providers")]),
        }
        for name, mod in stubs.items():
            sys.modules[name] = mod
            setattr(pkg, name.split(".", 1)[1], mod)
        loaded = {name: importlib.import_module(name) for name in _MODULES}
    finally:
        sys.path.remove(str(root))
        for k in [k for k in sys.modules if k == "app" or k.startswith("app.")]:
            del sys.modules[k]
        sys.modules.update(ours)
    return types.SimpleNamespace(**{name.rsplit(".", 1)[1]: mod for name, mod in loaded.items()})


def _run(coro: Coroutine[Any, Any, Any]) -> Any:
    """Run a coroutine that never suspends (the no-provider paths) without an event loop."""
    try:
        coro.send(None)
    except StopIteration as done:
        return done.value
    coro.close()
    raise RuntimeError("the coroutine suspended; the demo only runs the no-model paths")


def extract_payslip(data: bytes, file_name: str, media_type: str) -> dict[str, Any]:
    """What the LLM service returns for this file with no model configured (services/llm
    app/extract/payslip.py `extract`, provider None): the text layer read by the rules parser."""
    m = modules()
    p = m.payslip
    text = m.text.pdf_text(data) if media_type == "application/pdf" else data.decode("utf-8", "replace") if media_type.startswith("text/") else ""
    rules = m.rules.parse_payslip_text(text, file_name) if m.text.has_text(text) else None
    if rules:
        p._tidy_columns(rules["fields"], text)
    result: dict[str, Any] = p._rules_result(rules, None)
    result["llmStatus"] = "off"
    result["fileName"] = file_name
    return result


def explain(topic: str, facts: dict[str, Any]) -> dict[str, Any]:
    """Anika's explanation with no model: the service's template (services/llm app/anika/explain.py)."""
    out: dict[str, Any] = _run(modules().explain.explain(topic, facts, None))
    return out
