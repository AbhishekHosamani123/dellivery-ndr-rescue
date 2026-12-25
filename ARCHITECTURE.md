# Architecture

```mermaid
flowchart LR
    TMS[Dellivery TMS] -->|webhook and polling| D
    subgraph Cloudflare
        W[Worker: routes in index.ts] --> D[Desk: one Durable Object per TMS key]
        D --> A[Agent: agent.ts]
        A --> R[Rules and address parser]
        A -->|masked text only| L[LLM on Workers AI]
        W --> P[Shop: one Durable Object with orders and products]
        P --- Q[(SQLite)]
        D --- S[(SQLite)]
    end
    C[Demo shop and customer chat] --> W
    O[Merchant dashboard] --> W
    X[ChatGPT, Claude, Gemini] -->|MCP with OAuth| W
    D -->|saved decisions| TMS
    P <-->|queue and webhook| E[WhatsApp gateway: Evolution API]
    D -->|rescue chat| P
```

## Files

| File | Job |
|---|---|
| `src/index.ts` | HTTP routes: test hooks, chat, console, webhook |
| `src/desk.ts` | Storage, timers, TMS writes, metrics and takeover |
| `src/agent.ts` | Decides what to say and which changes to make |
| `src/understand.ts` | Turns a message into facts, with rules and the LLM |
| `src/address.ts` | Reads addresses and masks personal data |
| `src/replies.ts` | Every sentence the agent can say, in four languages |
| `src/tms.ts` | TMS client: retries, rate limit and idempotency |
| `src/dates.ts` | Which dates and slots can be booked |
| `src/catalogue.ts` | The demo shop's products and search, shared by the server and the shop |
| `src/shop.ts` | Orders, prices, stock and sales reports |
| `src/marketing.ts` | Customers, campaigns, coupons, reviews and the WhatsApp queue |
| `src/team.ts` | The class that runs as the shop's Durable Object: team, tasks, campaign approvals, notes and the activity log |
| `src/roles.ts` | What each role may do, in one function used by the server and the dashboard |
| `src/reports.ts` | Groups orders for the report builder |
| `src/skills.ts` | Step-by-step jobs for AI apps |
| `src/activity.ts` | Says in simple words what a change was |
| `src/growth.ts` | The rules for customer groups, safe discounts, ideas and profit. No storage, so all of it is tested |
| `src/whatsapp.ts` | The client for the WhatsApp gateway, and reading what it sends us |
| `src/orders.ts` | The steps an order can take |
| `src/samples.ts` | Made-up orders for the charts |
| `src/llm.ts` | The one place that calls the LLM |
| `src/mcp.ts` | The tools for AI apps. Each calls a dashboard route |
| `src/connect.ts` | Password check, and the OAuth login that connects AI apps |
| `src/advice.ts` | Product suggestions for shoppers and drafts of campaign messages |
| `web/shop/` | The demo shop and its chat panel (React) |
| `web/merchant/` | The merchant dashboard at `/console`, with the ops console (React) |
| `web/chat.*` | The plain customer chat (JavaScript) |

## From an order to a rescue

1. The shop sends only product ids and quantities. The server sets the price and checks the stock.
2. The merchant packs the order and hands it to the courier. Each step is checked against the list in `orders.ts`.
3. When a delivery fails, the order is marked first and then the TMS delivery is made, so two clicks cannot start two chats. If the TMS does not answer, the order goes back to its earlier step.
4. The agent chats with the customer. The order shows how the chat is going.
5. Once it is fixed, the merchant sends the order out again or takes it back into stock.

## From a left cart to a sale

1. The shop tells the server what is in a cart, under a random number that the browser made. No name or contact is sent.
2. `growth.ts` puts each person in one group at most. A cart counts as left after 10 minutes.
3. The merchant opens a group, changes the offer and approves it. The server checks the discount again: at least 15% of each price must be left after the product's cost.
4. Each person gets their own text about the product they left. They see it in the shop. Those who joined on WhatsApp get it there too.
5. Just before each WhatsApp message, the server checks again that the campaign runs, and that the person has not said STOP or bought.
6. An order with the code counts as a result. Nobody gets a second offer within a week.

## What happens when a customer writes

1. The desk stores the message. Messages in one chat are handled one at a time.
2. Rules read clear messages, such as STOP, "yes" or "tomorrow morning". Our own parser reads addresses.
3. For anything else, personal data is masked and the LLM returns facts as JSON. The code checks every field.
4. The agent updates a draft, asks for what is missing, then asks the customer to confirm.
5. After a "yes", each change is saved as a decision and sent to the TMS.
6. The reply is chosen from fixed text, and the timeline is updated.

## Data model

| Table | Holds |
|---|---|
| `shipments` | The NDR event and a link to its chat |
| `conversations` | Status, language, who is in control, draft, timer, tokens used |
| `messages` | Every message, from the agent, customer or ops |
| `decisions` | Each TMS change and its state: pending, saved, refused, replaced or failed |
| `events` | The timeline of each shipment |
| `opted_out` | A hash of the phone number and name of customers who said STOP |
| `settings` | Brand rules and the feed position |

The shop has its own database with `products` (price, cost, stock, on sale), `orders`, `carts`, `views`, `campaigns`, `offers`, `coupons`, `reviews`, `changes` (for undo), `subscribers` and `outbox` (WhatsApp) and `settings`.

## Never booking twice

The TMS sometimes saves a write but loses the answer. A plain retry would then book twice.

- The decision is saved **before** it is sent, and its id is the idempotency key. Every retry uses the same key, even after a restart.
- If all five tries fail, the decision stays pending and is sent again each minute. The customer is told it is not saved yet.
- If the customer changes their mind, a new decision replaces the pending one.

## Choices and trade-offs

| Choice | Why | Cost |
|---|---|---|
| In rescue chats, the LLM reads but never replies or writes | It cannot promise a discount or book a wrong date by itself | Replies sound less natural |
| Addresses are read by code, not the LLM | Legal does not allow addresses in AI logs | Unusual formats may need another question |
| Rules first, then the LLM | Clear messages are free and instant, and the agent still works when the LLM is down | Rules must be maintained in four languages |
| One Durable Object per TMS key | One place counts the 30-a-minute limit and holds the timers | One desk handles its chats on a single thread |
| Customers go before feed polling in the rate limit | A chat should not wait for a bulk import | The first import of 2,000 events takes about 5 minutes |
| MCP tools call the dashboard's own routes | One set of checks for people and AI apps | A tool can only do what the dashboard can |
| A shopper joins WhatsApp by writing first | It proves the number is theirs and that they agreed. Nobody can sign up a stranger | One more step for the shopper |
| A WhatsApp message with an unclear result is not sent again | Better one missed message than two | A timeout can lose a message |
| OAuth for AI apps, not a copied key | The AI app never sees the password, and each app can be disconnected | Needs a KV store for the connections |
| The webhook only triggers a check of the feed | It can drop events, and anyone could call it | A few extra TMS calls |
| Limit of 28 calls a minute, not 30 | Leaves room for clock differences | Slightly slower |

## Safety

- Names, phones, emails, long numbers and the addresses our parser finds are masked before the LLM. `tests/address.test.ts` and `tests/agent.test.ts` check this.
- Shop questions go to the LLM with emails and phone numbers masked.
- One middleware checks the role on every dashboard and MCP request, and reads it again each time. A route that is not listed is closed for the order team. Login codes have 80 random bits, and only their hash is stored.
- The activity log keeps who, when, which AI app and what. It never keeps customer names or message texts.
- AI apps connected through MCP get no customer names, phones or addresses. They look only, unless the person allows changes at login, and never get more than that person's role. Tools that cannot be undone are marked, so an AI app can ask first. The shop itself cannot force the app to ask.
- WhatsApp numbers are stored only for shoppers who joined. Messages from anyone else, and from groups, are dropped without being saved. The gateway must send a secret key with each message.
- A WhatsApp test goes only to the merchant's own number, so the dashboard cannot be used to write to strangers.
- Password tries and app registrations are limited per visitor address.
- Logs contain error types only, never message text.
- STOP works even while a person has taken over, and the console then refuses to send messages.
- An angry "stop wasting my time" ends the chat politely. It is not recorded as a legal opt-out.
- Test deliveries from the sandbox share one phone number, so an opt-out on one does not block the others.
