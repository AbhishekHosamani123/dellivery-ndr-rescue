# Discovery note: NDR rescue pilot

Sources: the client brief, the kick-off call, the 2,000 NDR events and the 300 sample conversations.

## The problem

About 18% of cash-on-delivery orders fail on the first attempt. Each one that is returned (RTO) costs the brand ₹150 to ₹200. A 40-person desk calls customers from a spreadsheet and reaches about 35% of them, usually after the courier has already marked the parcel for return. **The desk is too late, more than it is too small.**

## Users

| User | Needs |
|---|---|
| Customer | A quick fix in their own language, and no spam |
| NDR desk (Fatima's team) | To see every chat and take over the hard ones |
| Head of operations (Ritu) | Rescue numbers, and a cost per rescue to show finance |
| TMS engineer (Karan) | Gentle use of the TMS and no duplicate bookings |
| Courier | The right date, slot and address before the next run |

## Today and with the pilot

| Step | Today | Pilot |
|---|---|---|
| Failed attempt | Appears in a spreadsheet | Read from the TMS by webhook, and by polling every 5 minutes |
| First contact | A phone call, often too late | A chat within minutes |
| Fix | Typed in by hand | Confirmed by the customer, then written to the TMS |
| No answer | Called again, or returned | One reminder, then the desk |

## What the data says

| Reason in the 2,000 events | Share | Best fix |
|---|---|---|
| Customer not reachable | 38% | New slot |
| Address issue | 23% | House number, landmark and pincode |
| Asked for a later day | 14% | New slot |
| Refused, or not ordered | 13% | Another delivery, or a return without arguing |
| Cash not ready | 12% | Pay online, or a new slot |

About 87% of failures have a cause that a chat could fix. That is a ceiling, not a forecast, because many customers will not reply.

## Success metrics

| Metric | Now | Target in 4 weeks |
|---|---|---|
| RTO rate on pilot brands | 31% | Below 24% |
| Re-attempt success | Not given | Above 70% |
| Median time to resolve | Not given | Under 2 hours |
| Customers contacted within 30 minutes | Not measured | 95% (our proposal) |
| Cost per rescued shipment | Not measured | Below ₹10 |

The console shows contacted, resolved, rescued, time to resolve and AI cost. RTO rate and re-attempt success need delivery results that the sandbox does not provide.

**In week 1 we would measure** the reply rate by language and hour, how often customers say "no" at the confirmation, how many chats need a person, and whether re-attempts we booked were delivered.

## In scope

Chat in English, Hinglish, Hindi and Tamil. New slots, corrected addresses, switching to prepaid, returns, opt-outs, one reminder, human takeover and rules per brand.

## Out of scope

- **WhatsApp for the launch.** That needs an approved business account and approved templates. The pilot uses a web chat with the same flow. The demo can also link a normal number by QR code, which is fine for a test but not for a launch.
- **Discounts, refunds and complaints.** The agent never offers them.
- **Phone calls.** Only useful once we know how many customers ignore chat. The demo has a call inside the browser, to try the idea.
- **Courier route planning.** This stays in the TMS.

## Risks

| Risk | What we do |
|---|---|
| The TMS saves a booking but its answer is lost, so a retry books twice | Every write has a fixed idempotency key, saved before sending |
| Personal data reaches an AI provider | Our own code reads addresses. Names, phones and addresses are masked before the AI sees a message |
| The AI promises money | The AI never writes to customers. All replies are fixed text |
| The AI misunderstands | Nothing is written until the customer confirms it |
| Someone is messaged after STOP | An opt-out blocks both the agent and the desk, even while the TMS is down |
| The AI or the TMS is down | Rules take over from the AI. TMS writes are kept and sent later |

## Questions for Dellivery

1. How long after a failed attempt does the courier start the return? This sets our real deadline.
2. Should an opt-out cover one brand or every brand? We assume every brand.
3. After an address fix with no date chosen, does the courier try again on the next run? We assume yes.
4. Which hours are customers allowed to be messaged?
