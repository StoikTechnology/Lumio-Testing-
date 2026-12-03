"""Redis cache (optional — the service works without it)."""

from __future__ import annotations

import logging
from typing import Any

import orjson
from redis.asyncio import Redis
from redis.exceptions import RedisError

from app.config import get_settings

log = logging.getLogger("anika.cache")
_r: Redis | None = None


def redis() -> Redis:
    global _r
    if _r is None:
        _r = Redis.from_url(get_settings().redis_url, socket_timeout=1.0, socket_connect_timeout=1.0)
    return _r


async def get_json(key: str) -> Any | None:
    try:
        raw = await redis().get(key)
    except RedisError as e:
        log.warning("cache get failed: %s", e)
        return None
    return orjson.loads(raw) if raw else None


async def set_json(key: str, value: Any, ttl: int) -> None:
    try:
        await redis().set(key, orjson.dumps(value), ex=ttl)
    except RedisError as e:
        log.warning("cache set failed: %s", e)


async def ping() -> bool:
    try:
        return bool(await redis().ping())
    except RedisError:
        return False
