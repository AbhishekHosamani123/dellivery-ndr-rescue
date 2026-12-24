"""Client for the Dellivery TMS (transport management system).

The TMS allows 30 requests a minute, fails at random, and sometimes loses the
response to a write that actually succeeded. So every write carries an
Idempotency-Key built from a decision id. The caller saves the decision before
sending it, and any retry, even after a restart, reuses the same key.
"""

import asyncio
import hashlib
import random
import time
from collections import deque
from collections.abc import AsyncIterator
from datetime import date, datetime, timedelta, timezone

import httpx

IST = timezone(timedelta(hours=5, minutes=30))
SLOTS = ("morning", "afternoon", "evening")
MAX_DAYS_AHEAD = 3
SUNDAY = 6


class TMSError(Exception):
    """The TMS refused the request, so sending it again will not help."""

    def __init__(self, status: int, detail: str):
        super().__init__(f"TMS returned {status}: {detail}")
        self.status = status


class TMSUnavailable(Exception):
    """Every retry failed. A write may or may not have reached the TMS."""


class RateLimiter:
    """Allows at most `limit` calls in any `window` seconds."""

    def __init__(self, limit: int = 28, window: float = 60, clock=time.monotonic, sleep=asyncio.sleep):
        self.limit, self.window = limit, window
        self.clock, self.sleep = clock, sleep
        self.calls: deque[float] = deque()
        self.lock = asyncio.Lock()

    async def wait(self) -> None:
        async with self.lock:
            while True:
                now = self.clock()
                while self.calls and now - self.calls[0] >= self.window:
                    self.calls.popleft()
                if len(self.calls) < self.limit:
                    self.calls.append(now)
                    return
                await self.sleep(self.window - (now - self.calls[0]))


def allowed_dates(today: date | None = None) -> list[date]:
    """Dates the TMS accepts for a re-attempt: today to 3 days ahead, no Sundays."""
    today = today or datetime.now(IST).date()
    days = (today + timedelta(days=n) for n in range(MAX_DAYS_AHEAD + 1))
    return [day for day in days if day.weekday() != SUNDAY]


def idempotency_key(decision_id: str, action: str) -> str:
    return hashlib.sha256(f"{decision_id}:{action}".encode()).hexdigest()


class TMSClient:
    def __init__(
        self,
        base_url: str,
        api_key: str,
        *,
        limiter: RateLimiter | None = None,
        max_attempts: int = 5,
        transport: httpx.AsyncBaseTransport | None = None,
        sleep=asyncio.sleep,
    ):
        self.http = httpx.AsyncClient(
            base_url=base_url,
            headers={"Authorization": f"Bearer {api_key}"},
            timeout=10,
            transport=transport,
        )
        self.limiter = limiter or RateLimiter()
        self.max_attempts = max_attempts
        self.sleep = sleep

    async def close(self) -> None:
        await self.http.aclose()

    # Reads

    async def ndr_events(self, status: str = "open") -> AsyncIterator[dict]:
        """Yields every NDR event raw page by raw page, following next_page."""
        page = 1
        while page is not None:
            body = await self._request("GET", "/v1/ndr", params={"status": status, "page": page, "per_page": 50})
            yield body
            page = body.get("next_page")

    async def ndr_for(self, awb: str) -> dict:
        return await self._request("GET", "/v1/ndr", params={"awb": awb})

    async def shipment(self, awb: str) -> dict:
        return await self._request("GET", f"/v1/shipments/{awb}")

    async def pincode(self, pincode: str) -> dict:
        return await self._request("GET", f"/v1/pincodes/{pincode}")

    # Writes

    async def reattempt(self, awb: str, day: date, slot: str, note: str, decision_id: str) -> dict:
        if day not in allowed_dates():
            raise ValueError(f"{day} is not a date the TMS accepts")
        if slot not in SLOTS:
            raise ValueError(f"Unknown slot: {slot}")
        return await self._write(awb, "reattempt", {"date": day.isoformat(), "slot": slot, "note": note}, decision_id)

    async def update_address(
        self, awb: str, line1: str, landmark: str, city: str, pincode: str, decision_id: str
    ) -> dict:
        body = {"line1": line1, "landmark": landmark, "city": city, "pincode": pincode}
        return await self._write(awb, "address", body, decision_id)

    async def switch_to_prepaid(self, awb: str, decision_id: str) -> dict:
        return await self._write(awb, "payment-mode", {"mode": "prepaid"}, decision_id)

    async def confirm_rto(self, awb: str, reason: str, decision_id: str) -> dict:
        return await self._write(awb, "rto", {"reason": reason}, decision_id)

    async def opt_out(self, awb: str, decision_id: str) -> dict:
        return await self._write(awb, "opt-out", {}, decision_id)

    # Shared request handling

    async def _write(self, awb: str, action: str, body: dict, decision_id: str) -> dict:
        headers = {"Idempotency-Key": idempotency_key(decision_id, action)}
        return await self._request("POST", f"/v1/shipments/{awb}/{action}", json=body, headers=headers)

    async def _request(self, method: str, path: str, **kwargs) -> dict:
        problem = ""
        for attempt in range(1, self.max_attempts + 1):
            await self.limiter.wait()
            delay = min(2 ** (attempt - 1), 8) * random.uniform(0.5, 1)
            try:
                response = await self.http.request(method, path, **kwargs)
            except httpx.TransportError as error:
                problem = type(error).__name__
            else:
                if response.is_success:
                    return response.json()
                problem = f"status {response.status_code}"
                if response.status_code == 429:
                    delay = _retry_after(response, delay)
                elif response.status_code < 500:
                    raise TMSError(response.status_code, response.text[:200])
            if attempt < self.max_attempts:
                await self.sleep(delay)
        raise TMSUnavailable(f"{method} {path} failed {self.max_attempts} times, last: {problem}")


def _retry_after(response: httpx.Response, default: float) -> float:
    try:
        return max(float(response.headers["Retry-After"]), 0)
    except (KeyError, ValueError):
        return default
