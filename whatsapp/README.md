# WhatsApp

A small Worker of its own that links the shop to a WhatsApp number. It works like WhatsApp Web: the merchant opens
**Marketing → WhatsApp** in the dashboard, presses **Show the QR code**, and scans it on the phone with
**Linked devices → Link a device**. There is no gateway server, no API key and nothing to set up.

`npm run deploy` in the main folder builds and deploys both Workers. This one goes first, because the shop binds to it.

## Please note

- **Use a spare number.** It is not an official WhatsApp product. WhatsApp can block a number that sends too much.
- The keys of the link stay in the storage of the one Durable Object in here. **Disconnect** in the dashboard removes
  the shop from the phone and deletes every key.
- Nothing in here is public. The shop calls it through a binding, and it sends what arrives to `/api/webhooks/whatsapp`
  of the shop with a key that comes from `SESSION_SECRET`.

## How it works

- WhatsApp Web's protocol comes from [Baileys](https://github.com/WhiskeySockets/Baileys) (MIT). `src/socket.ts` stands
  in for the `ws` package, because a Worker opens its connections with `fetch`.
- An open connection keeps the object running, and the free plan has a daily limit for that. So it stays online for
  10 minutes after the last use, and then looks for new messages every 10 minutes. The numbers are in `src/state.ts`.
- What arrives is written down first, and kept until the shop has confirmed it.
- Messages from groups, channels and status updates are left out. So are messages that the merchant writes on the phone.

`tests/fake-whatsapp` has the same name and methods, and never talks to WhatsApp. Use it for tests.
