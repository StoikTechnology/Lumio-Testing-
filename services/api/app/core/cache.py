"""
Redis: engine-result cache, idempotent replies, rate limits.
Redis is an accelerator, never the system of record — if it is down the API keeps
working (cache misses, no rate limiting) and logs a warning.
"""

from __future__ import annotations

import logging
import time
from typing import Any

import orjson
from redis.asyncio import Redis
from redis.exceptions import RedisError

from .config import get_settings

log = logging.getLogger("lumio.cache")
_redis: Redis | None = None


def redis() -> Redis:
    global _redis
    if _redis is None:
        _redis = Redis.from_url(get_settings().redis_url, socket_timeout=1.0, socket_connect_timeout=1.0)
    return _redis


async def close() -> None:
    global _redis
    if _redis is not None:
        await _redis.aclose()
    _redis = None


async def get_json(key: str) -> Any | None:
    try:
        raw = await redis().get(key)
    except RedisError as e:
        log.warning("redis get failed: %s", e)
        return None
    return orjson.loads(raw) if raw else None


async def set_json(key: str, value: Any, ttl_s: int) -> None:
    try:
        await redis().set(key, orjson.dumps(value, option=orjson.OPT_NON_STR_KEYS), ex=ttl_s)
    except RedisError as e:
        log.warning("redis set failed: %s", e)


async def delete(key: str) -> None:
    try:
        await redis().delete(key)
    except RedisError as e:
        log.warning("redis delete failed: %s", e)


async def exists(key: str) -> bool:
    try:
        return bool(await redis().exists(key))
    except RedisError as e:
        log.warning("redis exists failed: %s", e)
        return False


async def set_once(key: str, ttl_s: int) -> bool:
    """True the first time a key is seen (SET NX) — used to de-duplicate events."""
    try:
        return bool(await redis().set(key, b"1", nx=True, ex=ttl_s))
    except RedisError as e:
        log.warning("redis setnx failed: %s", e)
        return True


async def hit(bucket: str, limit: int, window_s: int = 60) -> tuple[bool, int]:
    """Fixed-window rate limit. Returns (allowed, retry_after_s)."""
    window = int(time.time() // window_s)
    key = f"rl:{bucket}:{window}"
    try:
        pipe = redis().pipeline()
        pipe.incr(key)
        pipe.expire(key, window_s + 1)
        count, _ = await pipe.execute()
    except RedisError as e:
        log.warning("rate limit unavailable: %s", e)
        return True, 0
    return count <= limit, window_s - int(time.time() % window_s)


async def ping() -> bool:
    try:
        return bool(await redis().ping())
    except RedisError:
        return False
