/**
 * What our letters say and look like. Pure functions: a letter is first put together as a `Sheet`,
 * and then drawn twice, as a page and as plain text.
 *
 * Mail programs know little of the web, so the page is made of tables with their styles inside.
 * `html` escapes every value that is put in.
 */

import { html } from 'hono/html';
import { priceCart, productById, type Product } from './catalogue.ts';
import type { Design } from './mailbox.ts';
import type { OrderStatus, ShopOrder } from './orders.ts';

/** `site` is the shop's address on the web, and `address` is the merchant's email. */
export interface Sender { name: string; address: string; site: string }
export interface Coupon { code: string; percent: number; /** A day, such as "28 December". */ until: string }
export interface Sheet {
  title: string;
  /** An empty line starts a new paragraph. */
  text: string;
  product?: Pick<Product, 'id' | 'name' | 'price' | 'was' | 'photos'>;
  coupon?: Coupon;
  order?: ShopOrder;
  /** How far the order had come when this was written. */
  step?: OrderStatus;
  button?: { label: string; url: string };
  /** Why this person gets the letter. */
  why: string;
  /** Where the offers can be stopped. */
  stop?: string;
}

const INK = '#0f172a';
const TEXT = '#334155';
const SOFT = '#64748b';
const EDGE = '#e2e8f0';
const WASH = '#f8fafc';
const BLUE = '#0a6fd1';
const AMBER = '#b45309';

type Html = ReturnType<typeof html>;
const rupees = (amount: number) => `₹${amount.toLocaleString('en-IN')}`;
const photo = (site: string, id: string) => `${site}/photos/${encodeURIComponent(id)}-400.webp`;
const paragraphs = (text: string) => text.trim().split(/\n\s*\n/);

// What the letters about an order say

const WAY: [OrderStatus, string][] = [['new', 'Order placed'], ['packed', 'Packed'], ['shipped', 'Out for delivery'], ['delivered', 'Delivered']];
/** Someone still waits for this parcel, so the letter also shows what to pay and where it goes. */
const WAITING: OrderStatus[] = ['new', 'shipped', 'failed'];

export interface Note { subject: string; title: string; text: string; button: { label: string; path: string } }

type OrderLine = ShopOrder['lines'][number];
const nameOf = ({ id, name }: OrderLine) => name ?? productById(id)?.name;

/** What we write when an order reaches a step. Null when the step needs no letter. */
export function orderNote(order: ShopOrder, step: OrderStatus): Note | null {
  const hi = `Hi ${order.name.split(' ')[0]},`;
  const [first, ...others] = order.lines;
  const total = rupees(order.total);
  const back = order.paid ? `You get your ${total} back.` : 'You do not have to pay anything.';
  const what = `${nameOf(first)}${others.length ? ` and ${others.length} more` : ''}`;
  const see = { label: 'See your order', path: `/#/order/${order.id}` };
  const open = { label: 'Open the shop', path: '/' };
  const again = order.history.some(({ status }) => status === 'failed');
  const notes: Partial<Record<OrderStatus, Note>> = {
    new: { subject: `Your order is confirmed: ${what}`, title: 'Thank you for your order', text: `${hi} we have your order ${order.id} and start packing it. We write again when it is on its way.`, button: see },
    shipped: { subject: `${again ? 'On its way again' : 'Out for delivery'}: ${what}`, title: `Your order is on its way${again ? ' again' : ''}`, text: `${hi} the courier has your order ${order.id}. ${order.paid ? 'You have paid already, so you need no cash.' : `Please keep ${total} in cash ready.`}`, button: see },
    failed: { subject: `We could not deliver your order: ${what}`, title: 'We could not deliver your order', text: `${hi} the courier came, but could not hand over your order ${order.id}.\n\nTell us what suits you: another day, another address, or anything else. You get an answer at once, at any time of the day.`, button: { label: 'Choose what happens next', path: `/chat#${order.chat}` } },
    delivered: { subject: `Delivered: ${what}`, title: 'Your order was delivered', text: `${hi} we hope you like it. Tell other shoppers what you think. It takes one minute, and helps them choose.`, button: { label: 'Write a review', path: `/#/p/${first.id}` } },
    cancelled: { subject: `Your order was cancelled: ${what}`, title: 'Your order was cancelled', text: `${hi} your order ${order.id} was cancelled. ${back}\n\nIf this is a surprise, just reply to this letter.`, button: open },
    returned: { subject: `Your order goes back to the shop: ${what}`, title: 'Your order goes back to the shop', text: `${hi} we could not hand over your order ${order.id}, so it goes back to the shop. ${back}\n\nIf you still want it, you are welcome to order it again.`, button: open },
  };
  return notes[step] ?? null;
}

const details = ({ size, qty }: OrderLine) => [size && `Size ${size}`, qty > 1 && `${qty} pieces`].filter(Boolean).join(', ');

const sums = ({ subtotal, discount, coupon, shipping, codFee, total }: ShopOrder): [string, string][] => [
  ['Subtotal', rupees(subtotal)],
  ...(discount ? [[`Discount${coupon ? ` (${coupon})` : ''}`, `−${rupees(discount)}`] as [string, string]] : []),
  ['Shipping', shipping ? rupees(shipping) : 'Free'],
  ...(codFee ? [['Cash fee', rupees(codFee)] as [string, string]] : []),
  ['Total', rupees(total)],
];

const home = ({ name, to, city }: ShopOrder) => [name, to?.address, `${city} ${to?.pincode ?? ''}`.trim()].filter((line) => !!line) as string[];
const payment = ({ paid, total }: ShopOrder): [string, string[]] => (paid ? ['Paid online', ['You need no cash at the door.']] : ['Pay in cash on delivery', [`Please keep ${rupees(total)} ready.`]]);
const homeTitle = (step: OrderStatus) => (step === 'failed' ? 'We tried to deliver to' : 'We deliver to');

// The page

const table = (content: Html, style = '') => html`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="${style}">${content}</table>`;
const row = (content: Html, space = 24) => html`<tr><td style="padding-top:${space}px">${content}</td></tr>`;

/** The line that shows how far the order is. After a failed delivery, its third part is amber. */
function way(step: OrderStatus) {
  const reached = WAY.findIndex(([status]) => status === (step === 'failed' ? 'shipped' : step));
  return table(html`<tr>${WAY.map(([, name], index) => {
    const failed = step === 'failed' && index === reached;
    const done = index <= reached;
    return html`<td width="25%" valign="top" style="padding-right:6px">
<div style="height:6px;line-height:6px;font-size:6px;border-radius:3px;background:${failed ? '#f59e0b' : done ? BLUE : EDGE}">&nbsp;</div>
<div style="padding-top:8px;font-size:13px;line-height:18px;font-weight:${done ? 700 : 400};color:${failed ? AMBER : done ? INK : SOFT}">${failed ? 'Not delivered yet' : name}</div></td>`;
  })}</tr>`);
}

const items = (lines: OrderLine[], site: string) => table(html`${lines.map((line) => html`<tr>
<td width="64" valign="top" style="padding:14px 0;border-top:1px solid ${EDGE}"><img src="${photo(site, line.id)}" width="64" height="64" alt="" style="display:block;border:0;border-radius:10px"></td>
<td valign="top" style="padding:14px 12px;border-top:1px solid ${EDGE};font-size:15px;line-height:22px;color:${INK}"><b>${nameOf(line)}</b><br><span style="font-size:14px;color:${SOFT}">${details(line)}</span></td>
<td valign="top" align="right" style="padding:14px 0;border-top:1px solid ${EDGE};font-size:15px;line-height:22px;white-space:nowrap;color:${INK}">${rupees(line.price * line.qty)}</td></tr>`)}`);

const bill = (order: ShopOrder) => table(html`${sums(order).map(([name, amount], index, all) => {
  const last = index === all.length - 1;
  const style = `border-top:${index ? 0 : 1}px solid ${EDGE};padding:${index ? 0 : 14}px 0 8px;font-size:${last ? 18 : 15}px;line-height:22px;font-weight:${last ? 700 : 400};color:${last ? INK : TEXT}`;
  return html`<tr><td style="${style}">${name}</td><td align="right" style="${style};white-space:nowrap">${amount}</td></tr>`;
})}`);

const box = (title: string, lines: string[]) => table(html`<tr><td style="padding:16px 18px;background:${WASH};border:1px solid ${EDGE};border-radius:12px;font-size:15px;line-height:23px;color:${TEXT}">
<b style="color:${INK}">${title}</b>${lines.map((line) => html`<br>${line}`)}</td></tr>`);

const couponBox = ({ code, percent, until }: Coupon) => table(html`<tr><td align="center" style="padding:14px 10px;background:#ffffff;border:2px dashed ${BLUE};border-radius:12px;font-size:14px;line-height:20px;color:${TEXT}">
${percent}% off with your code<br><b style="font-family:Consolas,Menlo,'Courier New',monospace;font-size:21px;line-height:34px;letter-spacing:2px;color:${BLUE}">${code}</b><br>Until ${until}</td></tr>`);

/** The photo and the price stand side by side, and one below the other on a phone. Outlook needs a table for that. */
const productBox = ({ id, name, price, was, photos }: NonNullable<Sheet['product']>, coupon: Coupon | undefined, site: string) => table(html`<tr><td align="center" style="padding:20px;background:${WASH};border:1px solid ${EDGE};border-radius:14px;font-size:0">
<!--[if mso]><table role="presentation"><tr><td width="230" valign="middle"><![endif]-->
${photos ? html`<div style="display:inline-block;width:100%;max-width:230px;vertical-align:middle"><img src="${photo(site, id)}" width="230" alt="${name}" style="display:block;width:100%;height:auto;border:0;border-radius:12px"></div>` : ''}
<!--[if mso]></td><td width="260" valign="middle"><![endif]-->
<div style="display:inline-block;width:100%;max-width:260px;vertical-align:middle;text-align:left"><div style="padding:14px 0 14px 14px">
<div style="font-size:18px;line-height:25px;font-weight:700;color:${INK}">${name}</div>
<div style="padding:6px 0 14px;font-size:20px;line-height:26px;font-weight:700;color:${INK}">${rupees(price)}${was > price ? html` <span style="font-size:15px;font-weight:400;text-decoration:line-through;color:${SOFT}">${rupees(was)}</span>` : ''}</div>
${coupon ? couponBox(coupon) : ''}</div></div>
<!--[if mso]></td></tr></table><![endif]--></td></tr>`);

const button = ({ label, url }: { label: string; url: string }) => html`<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="${BLUE}" style="border-radius:10px;mso-padding-alt:14px 28px"><a href="${url}" style="display:inline-block;padding:14px 28px;font-size:16px;line-height:20px;font-weight:700;color:#ffffff;text-decoration:none">${label}</a></td></tr></table>`;

function page(sender: Sender, { title, text, product, coupon, order, step, button: next, why, stop }: Sheet) {
  const waiting = step && WAITING.includes(step);
  return html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${title}</title>
</head>
<body style="margin:0;padding:0;background:#eef2f7">
<div style="display:none;max-height:0;overflow:hidden">${paragraphs(text)[0]}</div>
${table(html`<tr><td align="center" style="padding:24px 12px;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<!--[if mso]><table role="presentation" width="600"><tr><td><![endif]-->
${table(html`
<tr><td style="padding:0 8px 16px"><a href="${sender.site}/" style="font-size:24px;line-height:32px;font-weight:700;color:${BLUE};text-decoration:none"><span style="color:#ff9d2e">&#10022;</span> ${sender.name}</a></td></tr>
<tr><td style="padding:32px 24px;background:#ffffff;border:1px solid ${EDGE};border-radius:16px">${table(html`
<tr><td><h1 style="margin:0;font-size:25px;line-height:33px;font-weight:700;color:${INK}">${title}</h1></td></tr>
${paragraphs(text).map((part) => row(html`<p style="margin:0;font-size:16px;line-height:26px;color:${TEXT}">${part.split('\n').map((line, index) => html`${index ? html`<br>` : ''}${line}`)}</p>`, 14))}
${step && (waiting || step === 'delivered') ? row(way(step)) : ''}
${product ? row(productBox(product, coupon, sender.site)) : coupon ? row(couponBox(coupon)) : ''}
${next ? row(button(next)) : ''}
${order ? row(items(order.lines, sender.site), 28) : ''}
${order && step && waiting ? html`${row(bill(order), 0)}${row(box(...payment(order)), 16)}${row(box(homeTitle(step), home(order)), 12)}` : ''}`)}</td></tr>
<tr><td style="padding:20px 8px;font-size:13px;line-height:20px;color:${SOFT}">Sent by ${sender.name}, ${sender.address}.<br>${why}${stop ? html`<br><a href="${stop}" style="color:${SOFT};text-decoration:underline">Stop these offers</a>` : ''}</td></tr>`, 'max-width:600px;text-align:left')}
<!--[if mso]></td></tr></table><![endif]--></td></tr>`)}
</body>
</html>`;
}

// Plain text, for programs that show no pages

function plain(sender: Sender, { title, text, product, coupon, order, step, button: next, why, stop }: Sheet): string {
  const waiting = step && WAITING.includes(step);
  return [
    title,
    text.trim(),
    product && `${product.name}, ${rupees(product.price)}`,
    coupon && `${coupon.percent}% off with your code ${coupon.code}, until ${coupon.until}.`,
    next && `${next.label}:\n${next.url}`,
    order && order.lines.map((line) => [nameOf(line), details(line), rupees(line.price * line.qty)].filter(Boolean).join(', ')).join('\n'),
    order && waiting && `${sums(order).map(([name, amount]) => `${name}: ${amount}`).join('\n')}\n${payment(order)[0]}.`,
    order && step && waiting && `${homeTitle(step)}:\n${home(order).join('\n')}`,
    `--\nSent by ${sender.name}, ${sender.address}.\n${why}${stop ? `\nStop these offers: ${stop}` : ''}`,
  ].filter(Boolean).join('\n\n');
}

export const drawLetter = (sender: Sender, sheet: Sheet): { html: string; text: string } => ({ html: String(page(sender, sheet)), text: plain(sender, sheet) });

/** Why someone gets a letter. */
export const WHY = {
  news: 'You get this letter because you ordered in our shop. Any question? Just reply to it.',
  offer: 'You get this letter because you asked for offers and confirmed this address.',
  confirm: 'Someone typed this address in our shop and asked for offers. If it was not you, do nothing. You get no offers then.',
  report: 'You get this report because you asked for it in your dashboard.',
  test: 'You get this letter because you connected this address in your dashboard.',
};
export const CONFIRM = { subject: 'Please confirm your email', text: 'You asked us for offers by email. Press the button, so we know that this address is yours.\n\nYou can stop the offers at any time, with one click.', label: 'Confirm my email' };

/** One finished letter of each design, for the dashboard. The customer in it does not exist. */
export function exampleLetter(design: Design, sender: Sender): { subject: string; html: string; text: string } {
  const link = (label: string) => ({ label, url: `${sender.site}/` });
  const draw = (subject: string, sheet: Omit<Sheet, 'title'> & { title?: string }) => ({ subject, ...drawLetter(sender, { title: subject, ...sheet }) });
  if (design === 'offer') {
    const product = productById('denim-jacket')!;
    return draw('Your jacket is still waiting', { text: `Hi Asha, we saved your cart. Take 10% off your ${product.name} with this code.`, product, coupon: { code: 'CART-7KQ2', percent: 10, until: '28 December' }, button: link('Use my offer'), why: WHY.offer, stop: `${sender.site}/` });
  }
  if (design === 'confirm') return draw(CONFIRM.subject, { text: CONFIRM.text, button: link(CONFIRM.label), why: WHY.confirm });
  if (design === 'report') return draw('Your shop yesterday', { text: 'Good morning. This was your shop yesterday.\n\nSales: ₹18,420\nOrders: 23\nWaiting to be packed: 6\n\nTwo products are almost sold out.', button: link('Open the dashboard'), why: WHY.report });
  const { items: cart, ...cost } = priceCart([{ id: 'linen-shirt', qty: 1, size: 'M' }, { id: 'backpack', qty: 1 }]);
  const order: ShopOrder = {
    id: 'SH-7KQ2M9XW4HTB', at: 0, name: 'Asha Rao', city: 'Pune', to: { phone: null, email: null, address: '12 MG Road, Camp', pincode: '411001' },
    lines: cart.map(({ product, qty, size }) => ({ id: product.id, qty, size, price: product.price })), ...cost, status: design, chat: 'example', awb: null, history: [], sample: true,
  };
  const { subject, button: next, ...note } = orderNote(order, design)!;
  return draw(subject, { ...note, order, step: design, button: link(next.label), why: WHY.news });
}
