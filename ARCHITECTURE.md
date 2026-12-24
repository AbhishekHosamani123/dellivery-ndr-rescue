# Architecture

Status: only the TMS client (`app/tms.py`) exists so far. The rest is the plan.

```mermaid
flowchart LR
    TMS[Dellivery TMS] -->|NDR events| O[Agent orchestrator]
    O <--> C[Customer web chat]
    O <--> L[LLM, sees masked text only]
    O --> D[(Postgres)]
    O -->|saved decisions| TMS
    D --> P[Ops console]
    P -->|human takeover| O
```

## Data model (planned)

| Table | Holds |
|---|---|
| `shipments` | AWB, NDR reason, language, current status |
| `conversations` | Shipment, state, who is in control (agent or human), reminder time |
| `messages` | Conversation, sender, text, time |
| `decisions` | Agreed outcome, its details, and whether the TMS has accepted it |
| `events` | Per-shipment timeline |

## Decisions and trade-offs

- **Save the decision, then write to the TMS.** The decision id makes the idempotency key, so a retry after a lost response or a restart cannot reschedule twice. A customer who changes their mind creates a new decision and a new key.
- **The LLM understands, code decides.** The LLM turns a message into structured data. Ordinary code checks dates, slots and pincodes and performs every write.
- **28 requests a minute, not 30.** This leaves a margin for clock differences. The limit is counted per running process, so with several processes the 429 handling is the backstop.
