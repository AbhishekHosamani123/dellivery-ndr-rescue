# Connect WhatsApp

The shop sends and receives WhatsApp messages through [Evolution API](https://github.com/EvolutionAPI/evolution-api). It links to a phone with a QR code, like WhatsApp Web. The site needs two settings: the gateway's address and its key.

**Before you start:** this is not an official WhatsApp product, and WhatsApp can block a number that sends unwanted messages. Use a spare number. For a real launch, use the official WhatsApp Business Platform.

## 1. Start a gateway

**If you already run Evolution API online,** for example on Render, use its address and its `AUTHENTICATION_API_KEY`. Go to step 2.

**Otherwise,** on a computer with Docker that stays on:

1. In this folder, make a file named `.env` with one line. Choose a long random key: `EVOLUTION_API_KEY=your-long-random-key`
2. Run `docker compose up -d`
3. Run `docker compose logs tunnel` and copy the address that ends in `trycloudflare.com`.

This free address changes when the tunnel restarts. Then repeat step 2 with the new one.

## 2. Tell the site

From the project folder:

```
npx wrangler secret put EVOLUTION_API_URL
npx wrangler secret put EVOLUTION_API_KEY
```

## 3. Scan the code

Open **WhatsApp** in the dashboard and press **Show the QR code**. On the phone, open WhatsApp, then **Linked devices**, then **Link a device**. Press **Send me a test** to check it.

## Who gets messages

A shopper joins by pressing **Get news on WhatsApp** on the order page, which writes to your number first. Nobody else ever gets a message or an answer. STOP ends all messages at once.
