# Shopi: an online shop with AI on both sides of the counter

**For shoppers:** a full shop with an AI salesperson. When a cash on delivery parcel fails, an AI agent chats or calls in English, Hinglish, Hindi or Tamil, fixes the problem, and writes the result back to the delivery system (TMS).

**For the merchant:** a dashboard that says what to do next, writes campaigns for people who almost bought, sends them by WhatsApp and email after a yes, and can be run from ChatGPT, Claude or Gemini.

Built for India AI Open 2026, Round 2 (Forward Deployed Engineer, Build). The assigned problem, **Dellivery NDR Rescue**, is the rescue agent, with its ops console under **Orders → Failed deliveries**.

[![Watch the 10-minute demo](web/public/demo.jpg)](https://dellivery-ndr-rescue.two27.workers.dev/#/demo)

- **Demo video (10 minutes):** https://dellivery-ndr-rescue.two27.workers.dev/#/demo
- **Shop:** https://dellivery-ndr-rescue.two27.workers.dev
- **Merchant dashboard:** https://dellivery-ndr-rescue.two27.workers.dev/console
- **Documents:** [discovery note](docs/discovery.md) and [architecture](ARCHITECTURE.md)

## Test logins

**No password is needed.** Press **Merchant dashboard** in the shop, then **Open the dashboard**. This is the real dashboard: pack orders, change prices, generate and approve campaigns, ask the AI, or connect an AI app. As anybody can open it, real customers stay hidden, offers stay inside the shop, and only the owner can link WhatsApp or email, publish products and texts, or change the team. The owner's login is in the submission form, not here, because this repository is public.

## Try it in five minutes

1. Open the shop. Press **Ask Shopi** and type, for example, `a gift for my sister under 1500`. Add something to the cart and place an order.
2. On the order page, choose a reason and press **Fail this delivery**. The agent opens a chat. To skip the shopping, use **See the AI fix a failed delivery** on the home page.
3. Reply in any of the four languages, for example `kal shaam ko bhej do`, then `haan`. Or press **Talk instead of typing** and speak (Chrome or Edge).
4. Open the dashboard in a second window. A card slides in when somebody orders, and again when the agent saves a delivery.
5. **Orders → Failed deliveries** shows the chat, the timeline and the update in the TMS. Take the chat over, reply as the team, and hand it back.
6. For a campaign, open the same product twice in the shop, or leave something in the cart. Then **Marketing → Opportunities** shows who almost bought. Check the offer and approve it. It appears in your shop within 20 seconds.
7. **Generate campaigns** on the same page lets the AI prepare one for every group. You approve each.
8. Press **Ask AI** and ask `What should I do first today?`

## The merchant dashboard

| Section | What is in it |
|---|---|
| **Overview** | Sales, orders, profit and deliveries against the time before, first steps, **Fix now**, and shoppers who almost bought. Also the morning **briefing**, tasks, a watchlist, alerts and an activity log |
| **Orders** | Ready lists, search, bulk packing, assigning and printing, a board to drag orders from step to step. **Failed deliveries** is the ops console with human takeover. **Agent rules** sets tone, languages and allowed actions per brand. Results per city |
| **Stock** | How many days each product lasts, what is stuck, a restock planner, and purchases on the way |
| **Profit** | What is left after costs, discounts and returns. The courier's **cash**: what is still to come, what is late, which parcel is missing. What returns cost and why they happen |
| **Marketing** | Offers for people who looked but did not add, added but did not buy, or have gone quiet. Approve, reject or stop them, see what they really brought, coupons, a festival plan, **WhatsApp** and **Email** |
| **Automation** | Rules such as "write a campaign when many carts are left", each with a preview and a log |
| **Products** | Add products with photos, prices, stock, a health check for every page, an AI writer, ideas, bought together, reviews |
| **Customers** | Groups, one page per customer, who is in the shop right now, repeat buyers, and an inbox for WhatsApp chats |
| **Insights and reports** | The path from visit to order and where people leave, best times, searches without a result, a report builder, a shop score, why sales changed, and a full **owner report** |
| **Workspace** | Connect ChatGPT, Claude or Gemini, the shop's memory for the AI, and the team |

`Ctrl+K` searches pages, orders, products and customers from anywhere.

### Team roles

| Role | May do |
|---|---|
| Owner | Everything. Only the owner changes the team or links WhatsApp and email |
| Manager | Orders, products, customers, campaigns and profit |
| Order team | Orders, deliveries, chats, stock and tasks. Sees no profit, customer list or campaigns |
| Demo merchant | Anybody, without a password: daily work and shop offers. Sees no real customer, and cannot send, publish or change the team |
| Only looks | Reads the figures, changes nothing, and sees no names, numbers, addresses or customer messages |

Each person has their own login code. It is shown once, and only its hash is stored. The server checks the role on every request, so a changed or removed login counts at once, also in AI apps.

Three years of made-up **sample orders** (about 7,000) fill the charts, so any days of the last two years can be chosen and compared with the days before. Visitor steps are kept for 90 days. They are marked as samples, and a link on the overview hides them.

## Campaigns by WhatsApp and email

The shop remembers what a browser looked at and what is in its cart, under a random number and without a name. From this it finds seven groups, and writes an offer for each with a discount that still earns money. **Nothing is sent before the merchant approves it.**

- **WhatsApp:** open **Marketing → WhatsApp**, press **Show the QR code** and scan it under **Linked devices**. No gateway server and no API key. Use a spare number, because this is not an official WhatsApp product ([details](whatsapp/README.md)).
- **Email:** open **Marketing → Email**, choose Gmail, Outlook, Zoho or another server, and enter an app password. It is stored encrypted.

Only people who asked for news get a message: those who wrote to the shop on WhatsApp first, or confirmed their address in a letter. One STOP, in WhatsApp or in the rescue chat, or one click in a letter ends it. WhatsApp sends at most 100 offers a day. The rescue chat and order news use the same number.

## Run the shop from an AI app (MCP)

The address is `https://dellivery-ndr-rescue.two27.workers.dev/mcp`. Add it as a custom connector in an app that supports remote MCP servers with OAuth. **MCP** at the top of the dashboard has the steps for each app, and shows when it is connected.

1. The app opens a login page of the shop. For the demo, press **Connect**: no password is needed. The owner and the team open **I am the owner or on the team** and log in there.
2. Choose **Only look** (48 tools) or **Look and make changes** (88 tools), and whether it may read contact details.
3. Ask, for example, "Give me an in-depth report of the last 30 days", "Which orders should I pack today?", "Create a campaign for people who left a cart", or "Give me the contact details of my best customers as a table".

The app works with the role of the person who connected it, and uses the same routes as the dashboard, so the same checks apply. A campaign it creates waits for approval first. Everything it changes is in the activity log under its name.

There are 20 **ready-made jobs**, such as the morning briefing, the restock plan or winning back customers. Each is a list of steps, offered as an MCP prompt and through `list_skills` and `get_skill`.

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
| Bonus: outbound voice call | Done in the browser: it rings, speaks and listens. A call to a real phone line needs a paid provider |
| Extra: shop, AI salesperson, dashboard, campaigns, MCP | Done |
| Extra: WhatsApp by QR code | Built. The code appears from Cloudflare. Not yet scanned with a real phone |
| Extra: email from the merchant's address | Built and tested with a stand-in mail server. Not yet with a real mailbox |

## Test hooks

They are on when `EVAL_HOOKS` is `on` in `wrangler.jsonc`.

```
POST /api/eval/conversations                 {"awb", "tms_api_key"}  ->  {"conversation_id", "messages": [{"text"}]}
POST /api/eval/conversations/{id}/messages   {"text"}                ->  {"messages": [{"text"}]}
```

## Results

| Check | Result |
|---|---|
| Automatic tests | 832 of 832 |
| Every dashboard page read as the demo merchant, on a local copy with a marked customer | 72 routes read, no name, number or address found |
| A campaign on a local copy, with a stand-in for WhatsApp and a test mail server: proposal, approval, one WhatsApp, one email, order with the code, STOP | All steps passed |
| Shop data made by the version before, opened by the new one | All orders kept |
| 40 requests to **Ask Shopi** with the real model | 39 of 40 |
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

The demo video is not in the repository. `node eval/film.mjs demo.mp4 --remote` cuts it into pieces and puts them in KV; without `--remote` it goes into the local copy. `/demo.mp4` puts the pieces together again.

## Known limits

- This is a demo shop. "Pay online" is a test that takes no money, and the photos are not products that you can buy.
- WhatsApp is linked the way WhatsApp Web is, which is unofficial. A real launch should use the WhatsApp Business Platform.
- The voice call runs in the browser. It needs Chrome or Edge, and how good it sounds depends on the voices of the computer.
- Sample customers cannot see an offer, so a campaign's results count only real shoppers.
- Product costs start as an estimate of 55% of the price, until the merchant types the real ones.
- Shoppers are recognised by their browser. There are no customer accounts with a password.
- Not built: supplier logins, and links to Shopify or WooCommerce.
- Dashboard answers come from an LLM and can be wrong. Its figures are worked out by code first.
- The TMS sandbox makes up its own product for each test delivery. The shop's product, brand and amount are kept only on our side.
- The 2,000 seeded deliveries are not contacted automatically. New ones are. Use **Contact the next 20** for the old ones.
- Unusual address formats may be read wrongly. The customer sees the address and must confirm it before it is saved.
- The free Cloudflare plan covers a limited number of AI answers a day. After that the rescue agent and the shop's search continue with rules only.
- Login codes are long and random, but there is no second factor. Changing the owner's password does not disconnect the owner's AI apps: use **Disconnect** for that.
- The AI apps are told to ask before they change anything. The shop cannot force them to.
- MCP was tested with the official MCP client library, not yet inside ChatGPT, Claude or Gemini. Which plans and countries allow custom connectors is up to those companies.

## AI usage log

| Date | Tool | Used for |
|---|---|---|
| 24 Dec 2026 | Claude Code | Studied the brief and data, proposed the design, and wrote the code, tests and documents. Redesigned the pages, choosing a component through the React Bits MCP. Wrote the Shopi-style shop from my earlier design, then the merchant dashboard and its MCP connection |
| 25 Dec 2026 | Claude Code | Listed the features of my two earlier projects and wrote them new here: customer groups, campaigns, coupons, profit, ideas, reviews and WhatsApp |
| 25 Dec 2026 | Claude Code | Redesigned the dashboard. The look is inspired by the ScaleSKUs dashboard, and the code is new. Added team roles, tasks, approvals, activity log, order board, report builder and the AI skills |
| 25 and 26 Dec 2026 | Claude Code | Several agents worked side by side, each in its own copy: the shop, the AI salesperson, WhatsApp by QR code, email, campaigns, stock, insights, automation, products and the owner report. One more only looked for weak points. Each part was read and tested before it was joined |
| In the product | Gemma 4 26B on Cloudflare Workers AI | Turns a masked customer message into structured data. In the rescue chat it never writes replies or TMS updates. It also talks with shoppers, answers the merchant's questions in the dashboard, and drafts campaign and product texts |

What AI got wrong during the build, and how it was caught:

- "Main ghar pe nahi tha" was read as an address. Caught by the 300 samples.
- One test customer's STOP silenced others who shared a phone number. Caught by the live tests.
- "I don't want it, take it back", said at the confirmation step, was read as "no". Caught by the live tests.
- The first MCP tools showed customer names, although the design says no AI sees them. Caught by checking the discovery note before release.
- Customers waited behind the import of 2,000 deliveries. Caught by using the live chat by hand.
- A message full of typos failed once on the live site although the same words worked six times after it, most likely because one LLM call timed out. Caught by the live tests. LLM calls are now tried twice.
- A guest could read a customer's name inside the agent's greeting, although the name itself was hidden. Caught by a test that places an order and then opens every page as a guest.
