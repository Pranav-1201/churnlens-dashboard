"""Phase 3. Limits and headers that a publicly reachable API needs (churn_intel/guard.py)."""
import asyncio

import pytest
from fastapi.testclient import TestClient

import main
from churn_intel import guard, settings

ORIGIN = {"Origin": "http://localhost:5173"}


@pytest.fixture(autouse=True)
def clean_env(monkeypatch):
    for name in ("CHURNLENS_ENV", "CHURNLENS_READ_ONLY", "CHURNLENS_API_KEY",
                 "CHURNLENS_MAX_UPLOAD_BYTES", "CHURNLENS_RATE_LIMIT_PER_MINUTE",
                 "CHURNLENS_TRUSTED_PROXIES"):
        monkeypatch.delenv(name, raising=False)


@pytest.fixture
def client(monkeypatch):
    """A client whose limiter starts empty and whose clock does not move."""
    test_client = TestClient(main.app)
    test_client.get("/livez")  # builds the middleware stack
    layer = main.app.middleware_stack
    while not isinstance(layer, guard.GuardMiddleware):
        layer = layer.app
    monkeypatch.setattr(layer, "limiter", guard.RateLimiter(clock=lambda: 0.0))
    return test_client


# -- settings ---------------------------------------------------------------

def test_the_limit_is_on_in_production_and_off_in_development(monkeypatch):
    assert settings.rate_limit_per_minute() == 0
    monkeypatch.setenv("CHURNLENS_ENV", "production")
    assert settings.rate_limit_per_minute() == settings.DEFAULT_RATE_LIMIT_PER_MINUTE > 0
    monkeypatch.setenv("CHURNLENS_RATE_LIMIT_PER_MINUTE", "5")
    assert settings.rate_limit_per_minute() == 5


@pytest.mark.parametrize("name,read", [
    ("CHURNLENS_RATE_LIMIT_PER_MINUTE", settings.rate_limit_per_minute),
    ("CHURNLENS_TRUSTED_PROXIES", settings.trusted_proxies),
])
def test_a_negative_setting_is_refused(monkeypatch, name, read):
    monkeypatch.setenv(name, "-1")
    with pytest.raises(ValueError, match=name):
        read()


# -- rate limit -------------------------------------------------------------

def test_requests_over_the_limit_get_429_and_the_next_window_is_free():
    now = [0.0]
    limiter = guard.RateLimiter(clock=lambda: now[0])
    assert [limiter.retry_after("a", 2) for _ in range(2)] == [None, None]
    now[0] = 45.0
    assert limiter.retry_after("a", 2) == 15
    assert limiter.retry_after("b", 2) is None  # another client is not affected
    now[0] = 60.0
    assert limiter.retry_after("a", 2) is None


def test_the_client_table_is_bounded(monkeypatch):
    monkeypatch.setattr(guard, "MAX_CLIENTS", 3)
    limiter = guard.RateLimiter(clock=lambda: 0.0)
    results = [limiter.retry_after(f"client-{i}", 1) for i in range(5)]
    assert results[:4] == [None] * 4 and results[4] is not None
    assert len(limiter._counts) == 4


def test_the_api_answers_429_that_a_browser_can_read(client, monkeypatch):
    monkeypatch.setenv("CHURNLENS_RATE_LIMIT_PER_MINUTE", "2")
    codes = [client.get("/shap-global", headers=ORIGIN).status_code for _ in range(2)]
    assert 429 not in codes
    refused = client.get("/shap-global", headers=ORIGIN)
    assert refused.status_code == 429
    assert refused.headers["retry-after"] == "60"
    assert "Too many requests" in refused.json()["detail"]
    # Without the CORS header the page would see a network failure, not this message.
    assert refused.headers["access-control-allow-origin"] == ORIGIN["Origin"]


def test_health_checks_are_never_limited(client, monkeypatch):
    monkeypatch.setenv("CHURNLENS_RATE_LIMIT_PER_MINUTE", "1")
    assert {client.get("/livez").status_code for _ in range(5)} == {200}


def test_a_forged_forwarded_header_does_not_buy_a_new_allowance(client, monkeypatch):
    def status(forwarded):
        return client.get("/shap-global", headers={"X-Forwarded-For": forwarded}).status_code

    monkeypatch.setenv("CHURNLENS_RATE_LIMIT_PER_MINUTE", "1")
    assert [status("10.0.0.1"), status("10.0.0.2")][1] == 429

    # Behind one proxy, only the entry that proxy appended counts.
    monkeypatch.setenv("CHURNLENS_TRUSTED_PROXIES", "1")
    assert status("1.1.1.1, 203.0.113.7") != 429
    assert status("2.2.2.2, 203.0.113.7") == 429
    assert status("1.1.1.1, 203.0.113.8") != 429


def _caller(peer, forwarded=None, proxies=0):
    headers = [(b"x-forwarded-for", forwarded.encode())] if forwarded else []
    return guard.client_address({"type": "http", "client": (peer, 1), "headers": headers}, proxies)


def test_one_ipv6_network_shares_one_allowance():
    # One IPv6 customer normally holds a whole /64 and can use any address in it.
    first, second = "2001:db8:1:2::1", "2001:db8:1:2:ffff:ffff:ffff:ffff"
    assert _caller(first) == _caller(second) != _caller("2001:db8:1:3::1")
    assert _caller("10.0.0.1", first, 1) == _caller("10.0.0.1", second, 1) == _caller(first)
    assert _caller("::ffff:203.0.113.7") == _caller("203.0.113.7") != _caller("203.0.113.8")


def test_a_forwarded_entry_that_is_not_an_address_falls_back_to_the_peer():
    assert _caller("10.0.0.1", "not-an-address", 1) == "10.0.0.1"


# -- body size --------------------------------------------------------------

def test_an_oversized_body_is_refused_before_it_is_parsed(client, monkeypatch):
    monkeypatch.setenv("CHURNLENS_READ_ONLY", "1")
    big = b"x" * (settings.MAX_JSON_BODY_BYTES + 1)
    assert client.post("/predict", content=big).status_code == 413
    # A read-only server refuses uploads anyway, but must not buffer them first.
    assert client.post("/upload", files={"file": ("t.csv", big, "text/csv")}).status_code == 413


def test_a_chunked_body_is_cut_off_at_the_cap(monkeypatch):
    """No declared length: reading must stop at the cap, not after the whole body."""
    monkeypatch.setenv("CHURNLENS_READ_ONLY", "1")
    chunk, pulled = b"x" * 8192, []

    async def endless():
        pulled.append(1)
        return {"type": "http.request", "body": chunk, "more_body": len(pulled) < 1000}

    async def reads_everything(scope, receive, send):
        while (await receive())["more_body"]:
            pass

    async def ignore(message):
        pass

    scope = {"type": "http", "path": "/predict", "headers": [], "client": ("1.2.3.4", 1)}
    with pytest.raises(guard.HTTPException) as refused:
        asyncio.run(guard.GuardMiddleware(reads_everything)(scope, endless, ignore))
    assert refused.value.status_code == 413
    assert len(pulled) == settings.MAX_JSON_BODY_BYTES // len(chunk) + 1


def test_a_chunked_oversized_body_gets_a_client_error(client, monkeypatch):
    monkeypatch.setenv("CHURNLENS_READ_ONLY", "1")
    res = client.post("/predict", content=(b"x" * 8192 for _ in range(100)))
    assert res.status_code in (400, 413), res.text


def test_uploads_keep_their_own_larger_cap_when_writes_are_allowed(client):
    csv = b"a,b\n" + b"1,2\n" * 50_000  # 200 kB, over the JSON cap
    assert client.post("/upload", files={"file": ("t.csv", csv, "text/csv")}).status_code == 200


# -- headers ----------------------------------------------------------------

def test_every_response_carries_the_safety_headers(client, monkeypatch):
    for path in ("/livez", "/no-such-route"):
        headers = client.get(path).headers
        assert headers["x-content-type-options"] == "nosniff"
        assert headers["x-frame-options"] == "DENY"
        assert "content-security-policy" not in headers  # /docs works in development
    monkeypatch.setenv("CHURNLENS_ENV", "production")
    assert "default-src 'none'" in client.get("/livez").headers["content-security-policy"]
