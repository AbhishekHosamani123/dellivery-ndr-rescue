/**
 * A stand-in for the delivery system (TMS), to run the project without a key: `npm run tms`.
 * It knows the calls that src/tms.ts makes, keeps everything in memory, and never fails.
 */

import { createServer } from 'node:http';

const PORT = Number(process.env.PORT ?? 8802);
const COUNT = Number(process.env.COUNT ?? 120);
const NAMES = ['Asha Rao', 'Kabir Shah', 'Meera Nair', 'Rohan Das', 'Tara Iyer', 'Imran Khan', 'Leela Menon', 'Arjun Gupta', 'Divya Ravi', 'Sneha Patel'];
const PLACES = [['Mumbai', '400013'], ['Delhi', '110016'], ['Chennai', '600017'], ['Bengaluru', '560038'], ['Jaipur', '302001'], ['Pune', '411001']];
const BRANDS = [['Kasturi', 'Face Serum'], ['Nilaya', 'Table Lamp'], ['Banjara', 'Linen Shirt'], ['Tez', 'Earbuds']];
const REASONS = { CUSTOMER_NOT_REACHABLE: 'No answer at the door', ADDRESS_ISSUE: 'House number missing', COD_NOT_READY: 'Cash not ready', CUSTOMER_REFUSED: 'Said not wanted', FUTURE_DELIVERY_REQUESTED: 'Asked for another day' };
const LANGUAGES = ['en', 'hinglish', 'hi', 'ta', null];

const events = [];
const shipments = new Map();
const answered = new Map();

function add({ reason_code, language, customer_name } = {}) {
  const n = events.length;
  const [city, pincode] = PLACES[n % PLACES.length];
  const [brand, item] = BRANDS[n % BRANDS.length];
  const reason = reason_code ?? Object.keys(REASONS)[n % 5];
  const event = {
    ndr_id: `NDR-${1000 + n}`, awb: `DLV${String(70000000 + n * 137)}`, brand, reason_code: reason, courier_remark: REASONS[reason] ?? reason, attempt_no: 1,
    attempted_at: new Date(Date.now() - (reason_code ? 0 : (COUNT - n) * 1_500_000)).toISOString(), payment_mode: 'COD', cod_amount: 299 + ((n * 173) % 2200),
    customer: { name: customer_name ?? NAMES[n % NAMES.length], phone: `+9190000${String(10000 + n)}`, preferred_language: language ?? LANGUAGES[n % 5] },
    address: { line1: `${12 + (n % 80)}, Station Road`, landmark: n % 3 ? 'Near the temple' : '', city, pincode },
    items: [{ sku: `SKU-${n}`, name: item, qty: 1 }],
  };
  events.push(event);
  shipments.set(event.awb, { awb: event.awb, status: 'NDR', payment_link: null, opted_out: false, timeline: [] });
  return event;
}
for (let n = 0; n < COUNT; n++) add();

const refuse = (status, code) => [status, { error: { code } }];

function answer(method, url, body) {
  const [, , kind, awb, action] = url.pathname.split('/');
  if (method === 'GET' && kind === 'ndr') {
    const one = url.searchParams.get('awb');
    const all = one ? events.filter((event) => event.awb === one) : events;
    const [page, size] = [Number(url.searchParams.get('page') ?? 1), Number(url.searchParams.get('per_page') ?? 50)];
    return [200, { data: all.slice((page - 1) * size, page * size), total: all.length, next_page: page * size < all.length ? page + 1 : null }];
  }
  if (kind === 'pincodes') return [200, { valid: /^[1-8]\d{5}$/.test(awb), serviceable: !awb.startsWith('79') }];
  if (kind === 'sandbox') return [201, add(body)];
  if (kind === 'webhooks') return [201, { ok: true }];
  const shipment = shipments.get(awb);
  if (!shipment) return refuse(404, 'NOT_FOUND');
  if (action === 'reattempt' && new Date(`${body.date}T12:00:00Z`).getUTCDay() === 0) return refuse(422, 'SUNDAY_NOT_ALLOWED');
  if (action === 'payment-mode') shipment.payment_link = `https://pay.example/${awb}`;
  if (action === 'opt-out') shipment.opted_out = true;
  if (action) shipment.timeline.push({ at: new Date().toISOString(), event: action, detail: Object.values(body).join(', ') });
  return [200, shipment];
}

createServer(async (request, response) => {
  let text = '';
  for await (const part of request) text += part;
  // A repeated write gets the first answer again, like the real system.
  const key = request.headers['idempotency-key'];
  const [status, result] = (key && answered.get(key)) || answer(request.method, new URL(request.url, 'http://localhost'), text ? JSON.parse(text) : {});
  if (key) answered.set(key, [status, result]);
  response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(result));
}).listen(PORT, () => console.log(`Stand-in delivery system on http://localhost:${PORT}`));
