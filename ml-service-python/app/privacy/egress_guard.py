"""Fail-closed network egress circuit breaker for sealed-cover Nipun protection."""

from __future__ import annotations

import json
import logging
import socket
import threading
from collections import Counter
from contextlib import contextmanager
from typing import Any, Iterator

import httpx

logger = logging.getLogger("nyayataranga.privacy")

_BLOCKED_THREAD_DEPTH: Counter[int] = Counter()
_BLOCK_LOCK = threading.Lock()
_ORIG_CONNECT = socket.socket.connect
_ORIG_CONNECT_EX = socket.socket.connect_ex


class SealedCoverEgressBlocked(RuntimeError):
    """Raised immediately before socket creation when sealed-cover policy blocks egress."""


def log_sealed_cover_block(context: str = "") -> None:
    """Emit standard stage/audit log marker confirming 0-byte local enforcement."""
    suffix = f" ({context})" if context else ""
    logger.warning("[SEALED-COVER] Egress blocked (0 bytes)%s", suffix)


def _guarded_connect(self: socket.socket, *args: Any, **kwargs: Any) -> Any:
    if _BLOCKED_THREAD_DEPTH.get(threading.get_ident(), 0) > 0:
        log_sealed_cover_block("socket.connect")
        raise RuntimeError("Outbound network egress hard-blocked under sealed_cover policy")
    return _ORIG_CONNECT(self, *args, **kwargs)


def _guarded_connect_ex(self: socket.socket, *args: Any, **kwargs: Any) -> Any:
    if _BLOCKED_THREAD_DEPTH.get(threading.get_ident(), 0) > 0:
        log_sealed_cover_block("socket.connect_ex")
        raise RuntimeError("Outbound network egress hard-blocked under sealed_cover policy")
    return _ORIG_CONNECT_EX(self, *args, **kwargs)


@contextmanager
def _block_outbound_network() -> Iterator[None]:
    """Re-entrant thread-scoped fail-closed guard blocking outbound sockets."""
    tid = threading.get_ident()
    with _BLOCK_LOCK:
        if not _BLOCKED_THREAD_DEPTH:
            socket.socket.connect = _guarded_connect  # type: ignore[method-assign]
            socket.socket.connect_ex = _guarded_connect_ex  # type: ignore[method-assign]
        _BLOCKED_THREAD_DEPTH[tid] += 1
    try:
        yield
    finally:
        with _BLOCK_LOCK:
            if _BLOCKED_THREAD_DEPTH.get(tid, 0) <= 1:
                _BLOCKED_THREAD_DEPTH.pop(tid, None)
            else:
                _BLOCKED_THREAD_DEPTH[tid] -= 1
            if not _BLOCKED_THREAD_DEPTH:
                socket.socket.connect = _ORIG_CONNECT  # type: ignore[method-assign]
                socket.socket.connect_ex = _ORIG_CONNECT_EX  # type: ignore[method-assign]


class FailClosedEgressGuard:
    """Outbound httpx wrapper that blocks all traffic when sealed_cover is active."""

    def __init__(self, client: httpx.Client | None = None) -> None:
        self._client = client
        self.outbound_bytes: int = 0

    @staticmethod
    def _estimate_bytes(**kwargs: Any) -> int:
        total = 0
        if kwargs.get("json") is not None:
            total += len(json.dumps(kwargs["json"]).encode("utf-8"))
        if kwargs.get("data") is not None:
            data = kwargs["data"]
            total += len(str(data).encode("utf-8"))
        if kwargs.get("files") is not None:
            files = kwargs["files"]
            entries = files.values() if isinstance(files, dict) else (val for _, val in files) if isinstance(files, (list, tuple)) else ()
            for val in entries:
                if isinstance(val, tuple) and len(val) >= 2 and isinstance(val[1], (bytes, bytearray)):
                    total += len(val[1])
                elif isinstance(val, (bytes, bytearray)):
                    total += len(val)
        return total

    def post(
        self,
        url: str,
        *,
        sealed_cover: bool = False,
        timeout: float = 30.0,
        **kwargs: Any,
    ) -> httpx.Response:
        """Execute POST if allowed; hard-block with SealedCoverEgressBlocked when sealed."""
        if sealed_cover:
            self.outbound_bytes = 0
            log_sealed_cover_block("httpx.post")
            raise SealedCoverEgressBlocked(
                "[SEALED-COVER] Egress blocked (0 bytes outbound)"
            )

        self.outbound_bytes = self._estimate_bytes(**kwargs)
        if self._client is not None:
            return self._client.post(url, timeout=timeout, **kwargs)

        with httpx.Client(timeout=timeout) as client:
            return client.post(url, **kwargs)
