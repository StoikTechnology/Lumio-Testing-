"""Job worker: `python -m app.worker`. Run one or more replicas; jobs are claimed with
FOR UPDATE SKIP LOCKED so two workers never run the same job (app/services/jobs.py)."""

from __future__ import annotations

import asyncio
import logging
import signal

from app.core.config import get_settings
from app.core.logging import setup_logging
from app.db.session import dispose, sessions
from app.services.jobs import drain_once

log = logging.getLogger("lumio.worker")


async def run(stop: asyncio.Event) -> None:
    s = get_settings()
    log.info("job worker started")
    while not stop.is_set():
        try:
            n = await drain_once(sessions())
        except Exception:  # noqa: BLE001 — keep the worker alive; the job stays pending
            log.exception("job batch failed")
            n = 0
        if n == 0:
            try:
                await asyncio.wait_for(stop.wait(), timeout=s.jobs_poll_s)
            except TimeoutError:
                pass
    await dispose()


def main() -> None:
    setup_logging(get_settings().log_level)
    stop = asyncio.Event()
    loop = asyncio.new_event_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        loop.add_signal_handler(sig, stop.set)
    loop.run_until_complete(run(stop))


if __name__ == "__main__":
    main()
