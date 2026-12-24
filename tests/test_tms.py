import asyncio
from datetime import date

import httpx
import pytest

from app.tms import RateLimiter, TMSClient, TMSError, TMSUnavailable, allowed_dates


class FakeTime:
    def __init__(self):
        self.now = 0.0
        self.sleeps = []

    def clock(self):
        return self.now

    async def sleep(self, seconds):
        self.sleeps.append(seconds)
        self.now += seconds


def run_with(handler, action):
    """Runs `action(client)` against a fake TMS and returns (result, fake time)."""
    fake = FakeTime()

    async def go():
        client = TMSClient(
            "https://tms.test",
            "test-key",
            limiter=RateLimiter(clock=fake.clock, sleep=fake.sleep),
            transport=httpx.MockTransport(handler),
            sleep=fake.sleep,
        )
        try:
            return await action(client)
        finally:
            await client.close()

    return asyncio.run(go()), fake


def test_lost_response_does_not_reschedule_twice():
    saved, requests = {}, []

    def handler(request):
        requests.append(request)
        saved.setdefault(request.headers["Idempotency-Key"], request.content)
        if len(requests) == 1:
            raise httpx.ReadTimeout("saved, but the response was lost")
        return httpx.Response(200, json={"ok": True})

    day = allowed_dates()[0]
    result, _ = run_with(handler, lambda c: c.reattempt("AWB1", day, "morning", "", "decision-1"))
    assert result == {"ok": True}
    assert len(requests) == 2
    assert len(saved) == 1


def test_a_new_decision_gets_a_new_key():
    keys = []

    def handler(request):
        keys.append(request.headers["Idempotency-Key"])
        return httpx.Response(200, json={})

    async def twice(client):
        day = allowed_dates()[0]
        await client.reattempt("AWB1", day, "morning", "", "decision-1")
        await client.reattempt("AWB1", day, "morning", "", "decision-2")

    run_with(handler, twice)
    assert keys[0] != keys[1]


def test_server_errors_are_retried():
    answers = [500, 503, 200]
    result, fake = run_with(lambda r: httpx.Response(answers.pop(0), json={"awb": "AWB1"}), lambda c: c.shipment("AWB1"))
    assert result == {"awb": "AWB1"}
    assert len(fake.sleeps) == 2


def test_429_waits_for_retry_after():
    answers = [httpx.Response(429, headers={"Retry-After": "17"}), httpx.Response(200, json={})]
    _, fake = run_with(lambda r: answers.pop(0), lambda c: c.shipment("AWB1"))
    assert fake.sleeps == [17]


def test_bad_request_is_not_retried():
    calls = []

    def handler(request):
        calls.append(request)
        return httpx.Response(422, text="bad pincode")

    with pytest.raises(TMSError):
        run_with(handler, lambda c: c.pincode("000000"))
    assert len(calls) == 1


def test_gives_up_after_five_attempts():
    calls = []

    def handler(request):
        calls.append(request)
        return httpx.Response(500)

    with pytest.raises(TMSUnavailable):
        run_with(handler, lambda c: c.shipment("AWB1"))
    assert len(calls) == 5


def test_reads_every_page():
    def handler(request):
        page = int(request.url.params["page"])
        return httpx.Response(200, json={"page": page, "next_page": page + 1 if page < 3 else None})

    async def pages(client):
        return [body["page"] async for body in client.ndr_events()]

    assert run_with(handler, pages)[0] == [1, 2, 3]


def test_rate_limit_holds_the_29th_call():
    fake = FakeTime()

    async def go():
        limiter = RateLimiter(limit=28, clock=fake.clock, sleep=fake.sleep)
        for _ in range(29):
            await limiter.wait()

    asyncio.run(go())
    assert fake.now == 60


def test_allowed_dates_skip_sunday():
    friday = date(2026, 12, 25)
    assert allowed_dates(friday) == [date(2026, 12, 25), date(2026, 12, 26), date(2026, 12, 28)]


def test_date_outside_the_window_is_never_sent():
    with pytest.raises(ValueError):
        run_with(lambda r: httpx.Response(200, json={}), lambda c: c.reattempt("A", date(2020, 1, 1), "morning", "", "d"))
