/** Lets AI apps such as ChatGPT, Claude and Gemini log in with OAuth. The merchant approves each app with the dashboard password. The demo needs none. */

import { AuthorizationError, CimdFetchError, OAuthProvider, type ConsentDescription, type OAuthResourceContext } from '@cloudflare/workers-oauth-provider';
import { createMcpHandler, type McpServer } from '@modelcontextprotocol/server';
import { Hono } from 'hono';
import { html } from 'hono/html';
import type { Env } from './desk.ts';
import { sha256 } from './hash.ts';
import type { Allowed } from './mcp.ts';
import { GUEST, hidesPeople, may, OWNER, ROLES, type Actor } from './roles.ts';

/** Every connection is kept under this one user. `member` in its data says who made it. */
export const MERCHANT = 'merchant';
const VIEW = 'shop:read';
const CHANGE = 'shop:write';
const CONTACTS = 'shop:contacts';

interface Connection { name: string; host: string; canChange: boolean; contacts?: boolean; member?: string; person?: string }
export interface ConnectedBy { member?: string; app?: string }

const mayTry = async (env: Env, request: Request, what: string) =>
  (await env.LOGIN_LIMIT.limit({ key: `${what}:${request.headers.get('CF-Connecting-IP') ?? 'local'}` })).success;

/** The owner uses the dashboard password, everyone else their own login code. Returns who it is, or what is wrong. */
export async function checkPassword(env: Env, request: Request, password: unknown): Promise<Actor | string> {
  if (!(await mayTry(env, request, 'login'))) return 'Too many tries. Please wait a minute.';
  const typed = String(password ?? '');
  if (env.CONSOLE_PASSWORD && (await sha256(typed)) === (await sha256(env.CONSOLE_PASSWORD))) return OWNER;
  return (typed && (await env.SHOP.get(env.SHOP.idFromName('main')).memberByCode(typed))) || 'Wrong password or login code.';
}

/** The apps that are connected now, newest first. */
export async function connections(env: Env) {
  const { items } = await env.OAUTH_PROVIDER.listUserGrants(MERCHANT);
  return items
    .map(({ id, metadata, createdAt }) => ({ id, ...(metadata as Connection), member: (metadata as Connection).member ?? OWNER.id, at: createdAt * 1000 }))
    .sort((a, b) => b.at - a.at);
}

// The page where the merchant approves an app

const page = (content: unknown) => html`<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Connect an AI app</title>
<style>
  * { box-sizing: border-box; margin: 0; }
  body { min-height: 100vh; display: grid; place-items: center; padding: 20px; background: #f4f5f7; color: #172029; font: 16px/1.5 Figtree, system-ui, sans-serif; }
  main { width: min(440px, 100%); display: grid; gap: 16px; padding: 32px; background: #fff; border: 1px solid #e3e6ea; border-radius: 16px; }
  h1 { font-size: 24px; line-height: 1.25; overflow-wrap: anywhere; }
  p { color: #5b6b82; overflow-wrap: anywhere; }
  form, fieldset { display: grid; gap: 14px; }
  fieldset { border: 0; padding: 0; gap: 10px; }
  legend { padding: 0; font-weight: 600; margin-bottom: 8px; }
  .choice { display: flex; gap: 10px; align-items: start; }
  .choice input { margin-top: 5px; }
  .choice small { display: block; color: #5b6b82; font-size: 14px; }
  .password { display: grid; gap: 6px; font-weight: 600; }
  .password input { font: inherit; min-height: 44px; padding: 0 12px; border: 1px solid #8494a9; border-radius: 10px; }
  .buttons { display: flex; gap: 10px; }
  button { flex: 1; min-height: 44px; font: inherit; font-weight: 600; border: 1px solid #cfd9e6; border-radius: 10px; background: #fff; color: inherit; cursor: pointer; }
  button.main { background: #4b3f9e; border-color: #4b3f9e; color: #fff; }
  :focus-visible { outline: 3px solid #4b3f9e; outline-offset: 2px; }
  .demo { padding: 12px; background: #eeecf8; border-radius: 10px; color: #3a3180; }
  details { padding-top: 14px; border-top: 1px solid #e3e6ea; }
  summary { color: #5b6b82; cursor: pointer; }
  details form { margin-top: 14px; }
  .problem { color: #b42318; }
  .warning { padding: 12px; background: #fff6e5; border-radius: 10px; color: #8a5300; }
</style>
<main>${content}</main>
</html>`;

const demoIsOpen = (env: Env) => env.SHOP.get(env.SHOP.idFromName('main')).guests();

const accessChoice = (handle: string, change: boolean) => html`
    <input type="hidden" name="handle" value="${handle}">
    <fieldset>
      <legend>What may it do?</legend>
      <label class="choice"><input type="radio" name="access" value="view" ${change ? '' : 'checked'}><span>Only look<small>Sales, orders, products and customer chats. Names, phone numbers and addresses stay hidden.</small></span></label>
      <label class="choice"><input type="radio" name="access" value="change" ${change ? 'checked' : ''}><span>Look and make changes<small>Also update orders, prices and stock, and start campaigns. Your role still limits it.</small></span></label>
    </fieldset>`;

const loginForm = (handle: string, problem: string) => html`
  <form method="post">
    ${accessChoice(handle, false)}
    <fieldset>
      <legend>Contact details of customers</legend>
      <label class="choice"><input type="checkbox" name="contacts"><span>It may read them<small>Names, phone numbers, email and home addresses, for example for a contact list. Only the owner and managers can allow this. Each time is written in your activity log.</small></span></label>
    </fieldset>
    <label class="password">Dashboard password or your login code<input type="password" name="password" autocomplete="current-password"></label>
    ${problem ? html`<p class="problem" role="alert">${problem}</p>` : ''}
    <div class="buttons"><button class="main" name="decision" value="allow">Connect</button><button name="decision" value="deny">Cancel</button></div>
  </form>`;

/** The demo asks for no password. The owner's login has a form of its own, so that Enter or a password filled in by the browser never mixes the two up. */
const askMerchant = (app: ConsentDescription, handle: string, problem: string, demo: boolean) => page(html`
  <h1>Connect ${app.clientName} to ${demo ? 'the demo shop' : 'your shop'}?</h1>
  <p>${app.clientDomain ? html`This app is published by <b>${app.clientDomain}</b>.` : 'This app gave its own name, so we could not check it.'} Access goes to <b>${app.redirectHost}</b>.</p>
  ${app.redirectIsLoopback ? html`<p class="warning">This is an app on your computer. Go on only if you just started connecting it yourself.</p>` : ''}
  ${demo ? html`
  <form method="post">
    ${accessChoice(handle, true)}
    <p class="demo"><b>This is a demo. No password is needed.</b> Just press Connect.</p>
    <div class="buttons"><button class="main" name="decision" value="demo">Connect</button><button name="decision" value="deny">Cancel</button></div>
  </form>
  <details ${problem ? 'open' : ''}><summary>I am the owner or on the team</summary>${loginForm(handle, problem)}</details>` : loginForm(handle, problem)}
  <p>You can disconnect it at any time in the dashboard, under AI apps.</p>`);

export const authorize = new Hono<{ Bindings: Env }>();

authorize.onError((error, c) => {
  if (error instanceof AuthorizationError || error instanceof CimdFetchError) {
    return c.html(page(html`<h1>This link does not work any more</h1><p>Please go back to your AI app and connect again.</p>`), 400);
  }
  console.error(error.name, 'authorize');
  return c.html(page(html`<h1>Something went wrong</h1><p>Please go back to your AI app and try again.</p>`), 500);
});

async function show(env: Env, request: Request, problem = '') {
  const oauth = env.OAUTH_PROVIDER;
  const asked = await oauth.parseAuthRequest(request);
  const app = await oauth.describeConsent(asked);
  const { handle, headers } = await oauth.beginConsent(asked);
  headers.set('Content-Type', 'text/html; charset=utf-8');
  return new Response(String(await askMerchant(app, handle, problem, await demoIsOpen(env))), { status: problem ? 401 : 200, headers });
}

authorize.get('/', (c) => show(c.env, c.req.raw));

authorize.post('/', async (c) => {
  const oauth = c.env.OAUTH_PROVIDER;
  const form = await c.req.formData();
  const handle = String(form.get('handle'));
  const go = (headers: Headers) => new Response(null, { status: 302, headers });
  const demo = form.get('decision') === 'demo';
  if (!demo && form.get('decision') !== 'allow') return go((await oauth.denyConsent(c.req.raw, handle)).headers);

  const person = !demo ? await checkPassword(c.env, c.req.raw, form.get('password')) : (await demoIsOpen(c.env)) ? GUEST : 'This shop has no demo login now.';
  // The address still holds the app's request, so the page can be shown again.
  if (typeof person === 'string') return show(c.env, new Request(c.req.url, { headers: c.req.raw.headers }), person);

  const canChange = form.get('access') === 'change' && person.role !== 'viewer';
  const contacts = form.get('contacts') === 'on' && !hidesPeople(person.role) && may(person.role, 'GET', '/contacts');
  const { request, headers } = await oauth.approveConsent(c.req.raw, handle, { scope: [VIEW, ...(canChange ? [CHANGE] : []), ...(contacts ? [CONTACTS] : [])] });
  const app = await oauth.describeConsent(request);
  const { redirectTo } = await oauth.completeAuthorization({
    request,
    userId: MERCHANT,
    scope: request.scope,
    metadata: { name: app.clientName, host: app.redirectHost, canChange, contacts, member: person.id, person: `${person.name}, ${ROLES[person.role].name}` } satisfies Connection,
    props: { member: person.id, app: app.clientName } satisfies ConnectedBy,
  });
  headers.set('Location', redirectTo);
  return go(headers);
});

/** Adds `/mcp` and its login to the site. */
export function withMcp(site: Hono<{ Bindings: Env }>, build: (env: Env, origin: string, allowed: Allowed, by: ConnectedBy) => McpServer): ExportedHandler<Env> {
  const providerFor = (origin: string) => new OAuthProvider<Env>({
    resourceMetadata: { resource: `${origin}/mcp`, authorization_servers: [origin] },
    apiRoute: '/mcp',
    apiHandler: {
      fetch: (request, env, ctx) => {
        const { scope } = (ctx as OAuthResourceContext<unknown>).auth;
        return createMcpHandler(() => build(env, new URL(request.url).origin, { change: scope.includes(CHANGE), contacts: scope.includes(CONTACTS) }, (ctx.props ?? {}) as ConnectedBy)).fetch(request);
      },
    },
    defaultHandler: { fetch: (request, env, ctx) => site.fetch(request, env, ctx) },
    authorizeEndpoint: '/authorize',
    tokenEndpoint: '/oauth/token',
    clientRegistrationEndpoint: '/oauth/register', // Some apps cannot use a client metadata document yet.
    clientIdMetadataDocumentEnabled: true,
    scopesSupported: [VIEW, CHANGE, CONTACTS],
    requiredScopes: [VIEW],
  });
  return {
    async fetch(request, env, ctx) {
      const { origin, pathname } = new URL(request.url);
      if (pathname === '/oauth/register' && !(await mayTry(env, request, 'register'))) {
        return Response.json({ error: 'temporarily_unavailable' }, { status: 429 });
      }
      return providerFor(origin).fetch(request, env, ctx);
    },
  };
}
