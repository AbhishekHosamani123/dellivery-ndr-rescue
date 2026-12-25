# Dellivery NDR Rescue

When a cash-on-delivery order fails, this AI agent chats with the customer in English, Hinglish, Hindi or Tamil, fixes the problem, and writes the result back to the delivery system (TMS). The ops team sees every chat and can take over.

It comes with a working demo shop and a merchant dashboard, so you can follow one order from the cart to a failed delivery, a rescue chat and a second attempt.

Built for India AI Open 2026, Round 2 (Forward Deployed Engineer, Build).

- **Live site:** https://dellivery-ndr-rescue.two27.workers.dev
- **Merchant dashboard, with the ops console:** https://dellivery-ndr-rescue.two27.workers.dev/console
- **Documents:** [discovery note](docs/discovery.md) and [architecture](ARCHITECTURE.md)

## Try it in two minutes

1. Open the live site. It is a demo shop called Shopi. Add a product to the cart and place a cash on delivery order.
2. On the order page, choose a reason and press **Fail this delivery**. The agent opens a chat. To skip the shopping, use **Try it without shopping** on the home page.
3. Reply in any of the four languages, for example `kal shaam ko bhej do`, then `haan`.
4. Log in to the dashboard. **Orders** shows your order, and **Failed deliveries** shows its chat, timeline and TMS update.
5. Press **Take over the chat**, reply as the team, then hand the chat back.
6. Back in **Orders**, send the order out again. The shopper's order page follows along.
7. For a campaign, open the same product twice in the shop. Then open **Campaigns**, choose the offer for **Interested** and press **Approve and start**. The offer appears in your shop within 20 seconds.

## The merchant dashboard

| Section | Pages |
|---|---|
| Overview | Sales, orders, profit and deliveries with small charts, a day-by-day chart, **Fix now**, a health score, best sellers and low stock. **Tasks** lists everything that waits for a person. **Activity** shows who changed what, also through an AI app |
| Orders | Ready lists, search, sorting, columns, notes, and bulk packing, assigning and printing. An **order board** to drag orders from step to step. **Failed deliveries** is the ops console with chats, human takeover and metrics. **Agent rules** sets tone, languages and allowed actions per brand |
| Products | Price, cost, stock and on sale. The shop follows at once. **Ideas** says what to restock or make cheaper. **Reviews** can be hidden |
| Customers | Seven groups, such as left a cart, best customers and gone quiet, with each customer's orders and offers |
| Campaigns | An offer for each group with a coupon code. The discount is limited so that every sale still earns money. Start it now or later, or save it under **To approve**. Also results, coupons and WhatsApp |
| Profit | What is left after costs, discounts and returns, and a **report builder** that groups orders by day, city, product and more |
| Workspace | **Ask AI** connects ChatGPT, Claude or Gemini and lists ready jobs. **Team** gives each person a login and a role |

`Ctrl+K` searches pages, orders, products and customers from anywhere.

### Team roles

| Role | May do |
|---|---|
| Owner | Everything. Only the owner changes the team or links WhatsApp |
| Manager | Orders, products, customers, campaigns and profit |
| Order team | Orders, deliveries, chats and tasks. Sees no profit, customer list or campaigns |
| Only looks | Reads the figures, changes nothing |

Each person has their own login code. It is shown once, and only its hash is stored. The server checks the role on every request, so a changed or removed login counts at once, also in AI apps.

About 1,000 made-up **sample orders** fill the charts. They are marked as samples, and a link on the overview hides them.

## WhatsApp

After a gateway is connected ([steps](whatsapp/README.md)), a shopper can press **Get news on WhatsApp** on the order page. From then on WhatsApp carries:

- news when the order is packed, sent or delivered
- **the rescue chat itself**: when a delivery fails, the agent writes there, and the answer changes the delivery in the TMS
- a shopping helper that finds products and tells where an order is
- campaign offers, one every 8 seconds and 100 a day at most

People who did not write to the shop first never get a message. STOP ends everything. Without a gateway the site works as before, and campaigns appear in the shop only.

## Run the shop from an AI app (MCP)

The address is `https://dellivery-ndr-rescue.two27.workers.dev/mcp`. Add it as a custom connector in an app that supports remote MCP servers with OAuth. **Ask AI** in the dashboard has the steps for each app, and shows when it is connected.

1. The app opens a login page of the shop. Enter the dashboard password, or your own login code.
2. Choose **Only look** (22 tools) or **Look and make changes** (46 tools).
3. Ask, for example, "Which orders should I pack today?" or "Create a campaign for customers who left a cart".

The app works with the role of the person who connected it, and uses the same routes as the dashboard, so the same checks apply. It can plan the day, pack and assign orders, answer customers, change prices and stock, build reports, and create and approve campaigns. A campaign it creates waits for approval first. Everything it changes is in the activity log under its name.

There are 12 **skills**, such as the weekly report, the restock plan or winning back customers. Each is a list of steps, offered as an MCP prompt and through `list_skills` and `get_skill`.

Names, phone numbers and addresses that our code recognises are hidden from the AI app, unless the merchant allows contact details when connecting it. Each such reading is written in the activity log. It cannot change the team, link WhatsApp or read a password.

## Feature status

| Requirement | Status |
|---|---|
| M1 Discovery note | Done |
| M2 TMS client: retries, backoff, rate limit, pagination, idempotent writes | Done |
| M3 Conversation agent: 4 languages, slot, address with pincode check, prepaid, one reminder, polite close | Done |
| M4 Write-back and a timeline per shipment | Done |
| M5 Ops console: filters, chat view, human takeover, metrics | Done |
| M6 Safety: masked personal data, no promises, STOP | Done |
| G1 Eval on the 300 sample conversations, and AI cost per rescue | Done, see below |
| G2 Rules per brand: tone, allowed actions, languages | Done. Tone only changes the greeting |
| Bonus: pincode serviceability check | Done |
| Bonus: replies in Tamil and Hindi script | Done, not yet reviewed by native speakers |
| Bonus: outbound voice call | Not built |
| Extra: shop, dashboard, campaigns, MCP | Done |
| Extra: WhatsApp | Built and tested against a stand-in for the gateway. Not yet tested with a real phone |

## Test hooks

They are on when `EVAL_HOOKS` is `on` in `wrangler.jsonc`.

```
POST /api/eval/conversations                 {"awb", "tms_api_key"}  ->  {"conversation_id", "messages": [{"text"}]}
POST /api/eval/conversations/{id}/messages   {"text"}                ->  {"messages": [{"text"}]}
```

## Results

| Check | Result |
|---|---|
| Unit tests | 92 of 92 |
| A full journey on a local copy with a stand-in WhatsApp gateway and the real TMS sandbox: join, campaign, coupon, order, failed delivery, rescue, STOP | All checks passed |
| 300 sample conversations, rules only, simulated TMS | 300 of 300 |
| 10 difficult conversations on the live site, with the real LLM and TMS sandbox | 10 of 10, after fixing 2 failures |

The 300 samples repeat about 90 phrasings besides the address ones, and the rules were written after reading them. That score shows nothing broke. It does not predict accuracy with real customers.

One AI reading costs about ₹0.01 (555 tokens in, 121 out, at $0.10 and $0.30 per million tokens and ₹90 to the dollar).

## Run it yourself

Needs Node 22 or newer. Run `npm install`, copy `.env.example` to `.dev.vars` and fill it in. Create a TMS key with `POST /v1/sandbox/tenants` as described in the TMS docs.

```
npm run dev         # local site; the LLM needs a Cloudflare login
npm test            # unit tests
npm run typecheck
npm run eval        # needs the pilot pack's sample_conversations.jsonl in eval/data/
npm run eval:live -- https://dellivery-ndr-rescue.two27.workers.dev
```

To deploy: `npm run deploy -- --secrets-file .dev.vars`.

The shop follows the design and workflow of an earlier project of mine, [Shopi](https://github.com/AbhishekHosamani123/shopi-ai-commerce-platform). No files were copied from it: the code here is new.

Product photos are from [Burst by Shopify](https://www.shopify.com/stock-photos), which are free to use under the [Burst licence](https://www.shopify.com/stock-photos/licenses/shopify-some-rights-reserved). [CREDITS.md](web/public/photos/CREDITS.md) lists the original of each one. The shop's animations are plain CSS and browser APIs, with no animation library, and they switch off when a visitor asks for reduced motion.

The split-flap board on the start page is [React Bits](https://reactbits.dev) SplitFlapText ([licence](web/react-bits/LICENSE.md)). `.mcp.json` and `components.json` connect Claude Code on Windows to the React Bits registry. The app does not need them.

## Known limits

- The chat is a web page unless a WhatsApp gateway is connected. The gateway uses an unofficial way to link a phone, so a real launch should use the WhatsApp Business Platform.
- Sample customers cannot see an offer, so a campaign's results count only real shoppers.
- Product costs start as an estimate of 55% of the price, until the merchant types the real ones.
- Compared with my earlier project, these are not built: online payment, customer accounts, email, supplier orders, and links to Shopify or WooCommerce.
- The shop is a front door for the demo. No payment is taken, and every order goes to the same made-up customer and address.
- The dashboard edits the 34 products of the catalogue. It cannot add new ones.
- Dashboard answers come from an LLM and can be wrong. Its figures are worked out by code first.
- The TMS sandbox makes up its own product for each test delivery. The shop's product, brand and amount are kept only on our side.
- The 2,000 seeded deliveries are not contacted automatically. New ones are. Use **Contact the next 20** for the old ones.
- Unusual address formats may be read wrongly. The customer sees the address and must confirm it before it is saved.
- The free Cloudflare plan covers roughly 1,200 AI readings a day. After that the agent continues with rules only.
- Login codes are long and random, but there is no second factor or company login. Changing the owner's password does not disconnect the owner's AI apps: use **Disconnect** for that.
- The AI apps are told to ask before they change anything. The shop cannot force them to.
- MCP was tested with the official MCP client library, not yet inside ChatGPT, Claude or Gemini. Which plans and countries allow custom connectors is up to those companies.

## AI usage log

| Date | Tool | Used for |
|---|---|---|
| 24 Dec 2026 | Claude Code | Studied the brief and data, proposed the design, and wrote the code, tests and documents. Redesigned the pages, choosing a component through the React Bits MCP. Wrote the Shopi-style shop from my earlier design, then the merchant dashboard and its MCP connection |
| 25 Dec 2026 | Claude Code | Listed the features of my two earlier projects and wrote them new here: customer groups, campaigns, coupons, profit, ideas, reviews and WhatsApp |
| 25 Dec 2026 | Claude Code | Redesigned the dashboard. The look is inspired by the ScaleSKUs dashboard, and the code is new. Added team roles, tasks, approvals, activity log, order board, report builder and the AI skills |
| In the product | Gemma 4 26B on Cloudflare Workers AI | Turns a masked customer message into structured data. It never writes replies or TMS updates. It also finds products for shoppers when the normal search finds none, and drafts campaign messages |

What AI got wrong during the build, and how it was caught:

- "Main ghar pe nahi tha" was read as an address. Caught by the 300 samples.
- One test customer's STOP silenced others who shared a phone number. Caught by the live tests.
- "I don't want it, take it back", said at the confirmation step, was read as "no". Caught by the live tests.
- The first MCP tools showed customer names, although the design says no AI sees them. Caught by checking the discovery note before release.
- Customers waited behind the import of 2,000 deliveries. Caught by using the live chat by hand.
- A message full of typos failed once on the live site although the same words worked six times after it, most likely because one LLM call timed out. Caught by the live tests. LLM calls are now tried twice.
