# Dellivery NDR Rescue

An AI agent that rescues failed cash-on-delivery orders over a WhatsApp-style chat and writes the result back to the delivery system (TMS).

Built for India AI Open 2026, Round 2 (Forward Deployed Engineer, Build).

## Feature status

| Feature | Status |
|---|---|
| TMS client: retries, rate limit, pagination, idempotent writes | Built, tested against a simulated TMS |
| Discovery note | Not started |
| Conversation agent | Not started |
| Write-back and timeline | Not started |
| Ops console | Not started |
| Safety: PII masking, no false promises, STOP | Not started |

## Setup

Needs [uv](https://docs.astral.sh/uv/).

```
uv run pytest
```

Settings are listed in `.env.example`. The design is in [ARCHITECTURE.md](ARCHITECTURE.md).

## AI usage log

| Date | Tool | Used for |
|---|---|---|
| 24 Dec 2026 | Claude Code | Wrote the TMS client, its tests and the first architecture draft |
