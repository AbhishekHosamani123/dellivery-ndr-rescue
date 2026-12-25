/** The merchant's email address: connecting it, what was sent, and the small pages behind the links in our letters. */

import { Hono, type Context } from 'hono';
import { html } from 'hono/html';
import { body, shop, whole, type App, type Ops, type Words } from '../http.ts';
import { exampleLetter } from '../letters.ts';
import { DESIGNS, passwordHelp, readAccount, senderName, TROUBLE, type Design, type Trouble, type Wrong } from '../mailbox.ts';

export const email = new Hono<Ops>();
/** Pages that nobody has to log in for. */
export const emailPublic = new Hono<App>();

/** Our server logs in at another one here, so nobody can use it to try out many passwords. */
const mayTry = async (c: Context<Ops>) => (await c.env.LOGIN_LIMIT.limit({ key: `mail:${c.get('actor').id}` })).success;
const TOO_MANY = { error: 'Too many tries. Please wait a minute.' };

email.get('/email', async (c) => c.json(await shop(c.env).mailState()));

email.get('/email/mails', async (c) => {
  const page = Number(c.req.query('page'));
  return c.json(await shop(c.env).mails(c.req.query('list') ?? 'all', whole(page, 1, 10_000) ? page : 1));
});

/** One letter of each design, with made-up data. */
email.get('/email/preview', async (c) => {
  const kind = c.req.query('kind') ?? '';
  if (!Object.hasOwn(DESIGNS, kind)) return c.json({ error: 'We have no letter of this kind.' }, 400);
  const { box } = await shop(c.env).mailState();
  return c.json(exampleLetter(kind as Design, { name: box?.name ?? 'Shopi', address: box?.address ?? 'your own address', site: new URL(c.req.url).origin }));
});

const FIELDS: Partial<Record<Trouble, Wrong['field']>> = { server: 'host', silent: 'host', safety: 'host', password: 'password', address: 'address' };

email.post('/email/connect', async (c) => {
  const { origin, hostname } = new URL(c.req.url);
  const account = readAccount(await body(c), ['localhost', '127.0.0.1'].includes(hostname) && !c.get('actor').app);
  if ('error' in account) return c.json(account, 400);
  if (!(await mayTry(c))) return c.json(TOO_MANY, 409);
  const trouble = await shop(c.env).linkMail(account, origin);
  return trouble ? c.json({ field: FIELDS[trouble], error: trouble === 'password' ? passwordHelp(account.host) : TROUBLE[trouble] }, 409) : c.json({ ok: true });
});

/** Goes only to the merchant's own address, so nobody can use the shop to write to strangers. */
email.post('/email/test', async (c) => {
  const store = shop(c.env);
  const { box } = await store.mailState();
  if (!box) return c.json({ error: 'Connect your email address first.' }, 409);
  if (!(await mayTry(c))) return c.json(TOO_MANY, 409);
  const trouble = await store.testMail();
  return trouble ? c.json({ error: trouble === 'password' ? passwordHelp(box.host) : TROUBLE[trouble] }, 409) : c.json({ ok: true });
});

email.put('/email/name', async (c) => {
  const store = shop(c.env);
  if (!(await store.mailReady())) return c.json({ error: 'Connect your email address first.' }, 409);
  await store.renameMail(senderName((await body(c)).name));
  return c.json({ ok: true });
});

email.post('/email/disconnect', async (c) => {
  await shop(c.env).unlinkMail();
  return c.json({ ok: true });
});

/** For people who ticked "offers" while no address was connected. */
email.post('/email/ask', async (c) => c.json({ asked: await shop(c.env).askToConfirm() }));

const WORDS: Record<string, string> = { connect: 'Connected an email address', test: 'Sent a test email', name: 'Changed the sender name', disconnect: 'Disconnected the email address', ask: 'Asked people to confirm their email address' };
export const emailWords: Words = { email: ({ id }) => (WORDS[id] ? [WORDS[id], 'email'] : null) };

// The pages behind the links in a letter

const HEADERS = {
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store',
};

const page = (icon: 'mail' | 'check', title: string, content: unknown) => html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
  * { box-sizing: border-box; margin: 0; }
  body { min-height: 100vh; display: grid; place-content: center; justify-items: center; gap: 22px; padding: 24px 16px; background: #eef4fb; color: #0f172a; font: 16px/1.6 Poppins, 'Segoe UI', Roboto, system-ui, sans-serif; }
  .logo { display: flex; align-items: center; gap: 8px; font-size: 25px; font-weight: 700; color: #0a6fd1; text-decoration: none; }
  svg { fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
  .logo svg { fill: #ffb454; stroke: #ff9d2e; stroke-width: 1; }
  main { width: min(440px, calc(100vw - 32px)); display: grid; justify-items: center; gap: 14px; padding: 36px 26px 30px; background: #fff; border: 1px solid #e2e8f0; border-radius: 20px; box-shadow: 0 18px 40px rgb(15 23 42 / 7%); text-align: center; animation: rise 320ms cubic-bezier(.2, .8, .2, 1) both; }
  .icon { display: grid; place-items: center; width: 60px; height: 60px; border-radius: 50%; background: #e6f2ff; color: #0a6fd1; }
  .icon.check { background: #e7f8ee; color: #15803d; }
  h1 { font-size: 23px; line-height: 1.3; }
  p { color: #475569; overflow-wrap: anywhere; }
  form { width: 100%; margin-top: 8px; }
  button { width: 100%; min-height: 50px; font: inherit; font-weight: 600; color: #fff; background: #0a6fd1; border: 1px solid #0a6fd1; border-radius: 12px; cursor: pointer; transition: background 150ms; }
  button:hover { background: #0859a8; }
  button.quiet { color: #0a6fd1; background: #fff; border-color: #b9d6f2; }
  button.quiet:hover { background: #f1f7fe; }
  main a { color: #0a6fd1; }
  :focus-visible { outline: 3px solid #0989ff; outline-offset: 3px; }
  @keyframes rise { from { opacity: 0; transform: translateY(10px); } }
  @media (prefers-reduced-motion: reduce) { main { animation: none; } }
</style>
</head>
<body>
<a class="logo" href="/"><svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5 14.4 9.6 21.5 12l-7.1 2.4L12 21.5l-2.4-7.1L2.5 12l7.1-2.4z"/></svg>Shopi</a>
<main>
<span class="icon ${icon}"><svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true">${icon === 'mail' ? html`<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m4 7 8 6 8-6"/>` : html`<path d="m5 12.5 4.5 4.5L19 7.5"/>`}</svg></span>
<h1>${title}</h1>
${content}
</main>
</body>
</html>`;

const ask = (path: string, label: string, quiet = false) => html`<form method="post" action="${path}"><button class="${quiet ? 'quiet' : ''}">${label}</button></form>`;

/** Mail programs open links by themselves to check them. So opening a page changes nothing, only its button does. `pressed` is set after "Start again". */
async function show(c: Context<App>, use: 'confirm' | 'stop', pressed = false) {
  const ticket = c.req.param('ticket')!;
  const now = await shop(c.env).mailChoice(use, ticket);
  if (!now) return c.html(page('mail', 'This link does not work any more', html`<p>If you deleted or changed your address in the shop, we do not write to the old one any more.</p><p><a href="/">Open the shop</a></p>`), 404, HEADERS);
  const address = html`<b>${now.address}</b>`;
  if (now.on) {
    return c.html(use === 'confirm' || pressed
      ? page('check', 'Thank you, that worked', html`<p>Our offers now come to ${address}. You can stop them with one click in every letter.</p><p><a href="/">Open the shop</a></p>`)
      : page('mail', 'Stop our offers?', html`<p>We send no more offers to ${address} then. You still get news about your own orders.</p>${ask(`/mail/stop/${ticket}`, 'Stop the offers')}`), 200, HEADERS);
  }
  return c.html(use === 'confirm'
    ? page('mail', 'Is this your address?', html`<p>Press the button, and our offers come to ${address}. You can stop them at any time.</p>${ask(`/mail/confirm/${ticket}`, 'Yes, send me offers')}`)
    : page('check', 'You get no more offers', html`<p>We send no offers to ${address}. You still get news about your own orders.</p>${ask(`/mail/start/${ticket}`, 'Start again', true)}`), 200, HEADERS);
}

emailPublic.get('/mail/confirm/:ticket', (c) => show(c, 'confirm'));
emailPublic.get('/mail/stop/:ticket', (c) => show(c, 'stop'));

/** Mail programs also call "stop" for their own "Unsubscribe" button. */
for (const [path, use, on] of [['confirm', 'confirm', true], ['stop', 'stop', false], ['start', 'stop', true]] as const) {
  emailPublic.post(`/mail/${path}/:ticket`, async (c) => {
    await shop(c.env).chooseOffers(use, c.req.param('ticket'), on);
    return show(c, use, on);
  });
}

/** The link in a letter. Only a browser says that a person navigates, so most programs that check links are not counted. */
emailPublic.get('/mail/open/:ticket', async (c) => c.redirect(await shop(c.env).openMail(c.req.param('ticket'), c.req.header('sec-fetch-mode') === 'navigate')));
