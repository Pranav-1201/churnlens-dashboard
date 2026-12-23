"""guard.py - request limits and response headers for a publicly reachable API (Phase 3).

One ASGI middleware in front of every route:
  - a per-client request limit (429 with Retry-After), so one visitor cannot use up the
    small instance the API runs on;
  - a body size cap (413), checked before the body is parsed. FastAPI reads a request body
    before it runs the read-only and API-key checks, so those alone do not protect memory;
  - safety headers on every response.

The counters live in this process, which is correct for the single worker this API runs
with (see DEPLOYMENT.md, section 3). More workers would each count separately.
"""
import ipaddress
import threading
import time

from starlette.datastructures import Headers, MutableHeaders
from starlette.exceptions import HTTPException
from starlette.responses import JSONResponse

from . import settings

WINDOW_SECONDS = 60
# Uptime monitors and the container health check must never be refused.
UNLIMITED_PATHS = frozenset({"/livez", "/health"})
# Beyond this many clients in one window, newcomers share one counter, so the table
# cannot grow without bound.
MAX_CLIENTS = 10_000


class RateLimiter:
    """Fixed one-minute window: simple, and bounded in memory because it is emptied when
    the window changes. A client can send up to twice the limit across a window edge."""

    def __init__(self, clock=time.monotonic):
        self._clock = clock
        self._lock = threading.Lock()
        self._window = None
        self._counts: dict[str, int] = {}

    def retry_after(self, client: str, limit: int) -> int | None:
        """Count one request. None when it is allowed, else seconds until the next window."""
        now = self._clock()
        window = int(now // WINDOW_SECONDS)
        with self._lock:
            if window != self._window:
                self._window, self._counts = window, {}
            if client not in self._counts and len(self._counts) >= MAX_CLIENTS:
                client = "(others)"
            self._counts[client] = self._counts.get(client, 0) + 1
            if self._counts[client] <= limit:
                return None
        return max(1, int((window + 1) * WINDOW_SECONDS - now))


def _client_key(address: str) -> str | None:
    """One key per client, or None if this is not an IP address. An IPv6 client usually
    controls a whole /64, so the network is counted, not each address in it."""
    try:
        ip = ipaddress.ip_address(address)
    except ValueError:
        return None
    if ip.version == 6:
        if ip.ipv4_mapped:
            return str(ip.ipv4_mapped)
        return str(ipaddress.ip_network((int(ip), 64), strict=False))
    return str(ip)


def client_address(scope, trusted_proxies: int) -> str:
    """The caller's address. X-Forwarded-For can be forged by the caller, so only the
    entries added by our own proxies (counted from the right) are believed."""
    peer = scope["client"][0] if scope.get("client") else "unknown"
    peer = _client_key(peer) or peer
    if trusted_proxies <= 0:
        return peer
    forwarded = ",".join(Headers(scope=scope).getlist("x-forwarded-for"))
    hops = [h.strip() for h in forwarded.split(",") if h.strip()]
    if len(hops) < trusted_proxies:
        return peer
    return _client_key(hops[-trusted_proxies]) or peer


class GuardMiddleware:
    def __init__(self, app, limiter: RateLimiter | None = None):
        self.app = app
        self.limiter = limiter or RateLimiter()

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        async def send_with_headers(message):
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                headers["X-Content-Type-Options"] = "nosniff"
                headers["X-Frame-Options"] = "DENY"
                headers["Referrer-Policy"] = "no-referrer"
                if not settings.docs_enabled():  # the /docs page needs scripts and styles
                    headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'"
            await send(message)

        limit = settings.rate_limit_per_minute()
        if limit and scope["path"] not in UNLIMITED_PATHS:
            client = client_address(scope, settings.trusted_proxies())
            wait = self.limiter.retry_after(client, limit)
            if wait is not None:
                response = JSONResponse(
                    {"detail": f"Too many requests. Try again in {wait} seconds."},
                    status_code=429,
                    headers={"Retry-After": str(wait)},
                )
                await response(scope, receive, send_with_headers)
                return

        max_body = settings.max_body_bytes()
        declared = Headers(scope=scope).get("content-length", "")
        if declared.isdigit() and int(declared) > max_body:
            response = JSONResponse({"detail": "Request body too large"}, status_code=413)
            await response(scope, receive, send_with_headers)
            return

        received = 0

        async def capped_receive():
            """A chunked request declares no length, so count what actually arrives."""
            nonlocal received
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > max_body:
                    raise HTTPException(413, "Request body too large")
            return message

        await self.app(scope, capped_receive, send_with_headers)
