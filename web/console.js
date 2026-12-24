const $ = (id) => document.getElementById(id);
const REFRESH_MS = 5000;

const STATUS = {
  open: 'Chatting', resolved: 'Resolved', closed: 'Closed', opted_out: 'Opted out', needs_ops: 'Needs ops', null: 'Not contacted',
};
const LANGUAGE = { en: 'English', hinglish: 'Hinglish', hi: 'Hindi', ta: 'Tamil' };

let page = 1;
let selected = null;
let drawnDetail = '';
let drawnMetrics = '';
let drawnList = '';
let draftReply = '';

const words = (code) => (code ?? '').toLowerCase().replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase());
const reasonName = (code) => words(code).replace(/^Cod /, 'COD ');
const when = (at) => new Date(at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Builds an element. Text is always set as text, never as HTML, because customers write it. */
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((child) => child != null));
  return node;
}

async function api(path, method = 'GET', body) {
  const response = await fetch(`/api/${path}`, {
    method,
    headers: body && { 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401 && path !== 'login') showLogin();
  if (!response.ok) throw new Error(data.error ?? 'Something went wrong.');
  return data;
}

function showLogin() {
  $('login').hidden = false;
  $('console').hidden = true;
}

/** Runs an action from a button, shows any problem, then refreshes. */
async function act(button, action) {
  button.disabled = true;
  $('notice').textContent = '';
  try {
    await action();
    await refresh();
  } catch (error) {
    $('notice').textContent = error.message;
  }
  button.disabled = false;
}

function drawMetrics(m) {
  const share = m.contacted ? `${Math.round((m.rescued / m.contacted) * 100)}%` : '–';
  const minutes = m.medianMs === null ? '–' : m.medianMs < 60_000 ? '< 1 min' : `${Math.round(m.medianMs / 60_000)} min`;
  const items = [
    [m.importing ? `${m.shipments}…` : m.shipments, m.importing ? 'Failed deliveries, importing' : 'Failed deliveries'],
    [m.contacted, 'Contacted'],
    [m.resolved, 'Resolved'],
    [`${m.rescued} (${share})`, 'Rescued, of contacted'],
    [minutes, 'Median time to resolve'],
    [m.needsOps, 'Needs ops'],
    [m.costPerRescue === null ? '–' : `₹${m.costPerRescue.toFixed(3)}`, 'AI cost per rescue'],
  ];
  // Redraw only on change, so a refresh never takes focus from the button.
  const key = JSON.stringify(items);
  $('waiting').textContent = m.needsOps;
  $('waiting').hidden = !m.needsOps;
  if (key !== drawnMetrics) $('metrics').replaceChildren(...items.map(([value, label]) => {
    // "Needs ops" is the desk's to-do list, so it opens that list.
    const opens = label === 'Needs ops';
    const node = el(opens ? 'button' : 'div', { className: `metric ${label.startsWith('Rescued') ? 'main' : ''}` },
      el('b', { textContent: value }), el('span', { textContent: label }));
    if (opens) node.addEventListener('click', () => showView('needs_ops'));
    return node;
  }));
  drawnMetrics = key;

  for (const [name, values] of [['reason', m.reasons], ['brand', m.brands]]) {
    const select = $('filters').elements[name];
    if (select.options.length === values.length + 1) continue;
    const current = select.value;
    select.replaceChildren(select.options[0], ...values.map((value) => el('option', { value, textContent: name === 'reason' ? reasonName(value) : value })));
    select.value = current;
  }
}

function drawList({ rows, total, pageSize }) {
  const key = JSON.stringify([rows, total, selected, page]);
  if (key === drawnList) return;
  drawnList = key;
  $('list').replaceChildren(...rows.map((row) => {
    const button = el('button', { className: `row ${row.awb === selected ? 'selected' : ''}`, type: 'button' },
      el('span', {}, el('strong', { textContent: row.name }), ` · ${row.brand} · ${row.city}`),
      el('span', { className: `tag ${row.status ?? ''}`, textContent: STATUS[row.status] + (row.controller === 'human' && row.status !== 'needs_ops' ? ' · ops' : '') }),
      el('span', { className: 'last', textContent: `${row.awb} · ${reasonName(row.reason)}${row.last_message ? ` · ${row.last_message}` : ''}` }));
    button.addEventListener('click', () => {
      selected = row.awb;
      drawnDetail = draftReply = '';
      refreshQuietly().then(() => {
        // On a phone the details are below the list.
        if (matchMedia('(max-width: 860px)').matches) $('detail').scrollIntoView({ block: 'start' });
      });
    });
    return button;
  }));
  if (!rows.length) $('list').append(el('p', { className: 'muted', textContent: 'No shipments match these filters.' }));
  $('count').textContent = `Page ${page} of ${Math.max(1, Math.ceil(total / pageSize))} · ${total} shipments`;
  $('previous').disabled = page === 1;
  $('next').disabled = page * pageSize >= total;
}

function drawDetail(d) {
  const key = JSON.stringify(d);
  if (key === drawnDetail) return;
  drawnDetail = key;
  const { event, conversation: c } = d;
  const actions = el('div', { className: 'actions' });
  const button = (label, action, className = '') => {
    const node = el('button', { type: 'button', textContent: label, className });
    node.addEventListener('click', () => act(node, action));
    actions.append(node);
  };

  if (!c) button('Start the chat', () => api(`ops/shipments/${event.awb}/contact`, 'POST'), 'primary');
  else {
    if (c.controller === 'human' && c.status !== 'opted_out') button('Hand back to agent', () => api(`ops/conversations/${c.id}/release`, 'POST'));
    else if (c.status !== 'opted_out') button('Take over', () => api(`ops/conversations/${c.id}/takeover`, 'POST'), 'primary');
    if (c.status === 'open' && c.controller === 'agent') button('Send reminder now', () => api(`ops/conversations/${c.id}/remind`, 'POST'));
    actions.append(el('a', { href: `/chat#${c.id}`, target: '_blank', rel: 'noopener', textContent: 'Open customer view' }));
  }

  const thread = d.messages.length && el('div', { className: 'thread' }, ...d.messages.map((message) =>
    el('div', { className: `message ${message.sender}` }, message.text,
      el('small', { textContent: `${words(message.sender)} · ${when(message.at)}` }))));

  let reply = null;
  if (c?.controller === 'human' && c.status !== 'opted_out') {
    const input = el('input', { value: draftReply, placeholder: 'Reply to the customer', ariaLabel: 'Reply to the customer', maxLength: 1000 });
    input.addEventListener('input', () => { draftReply = input.value; });
    const send = el('button', { className: 'primary', textContent: 'Send' });
    reply = el('form', { className: 'compose' }, input, send);
    reply.addEventListener('submit', (submit) => {
      submit.preventDefault();
      if (!input.value.trim()) return;
      act(send, async () => {
        await api(`ops/conversations/${c.id}/messages`, 'POST', { text: input.value });
        draftReply = '';
      });
    });
  }

  $('detail').replaceChildren(...[
    el('div', {},
      el('h2', { textContent: event.customer.name }),
      el('p', { className: 'muted', textContent: `${event.awb} · ${event.brand} · ${event.items.map((item) => item.name).join(', ')} · ₹${event.cod_amount}` }),
      el('p', { textContent: `${reasonName(event.reason_code)}: ${event.courier_remark}` }),
      el('p', { className: 'muted', textContent: `Original address: ${event.address.line1}, ${event.address.city}, ${event.address.pincode} · Phone ${event.customer.phone}` }),
      c && el('p', { className: 'muted', textContent: `${STATUS[c.status]} · ${LANGUAGE[c.language]} · ${c.controller === 'human' ? 'Handled by ops' : 'Handled by agent'}` })),
    actions,
    thread || null,
    reply,
    el('h3', { textContent: 'Timeline' }),
    el('ul', { className: 'timeline' }, ...d.timeline.map((item) =>
      el('li', {}, el('span', { className: 'muted', textContent: when(item.at) }),
        el('span', {}, el('strong', { textContent: words(item.kind) }), item.detail ? `: ${item.detail}` : '')))),
  ].filter(Boolean));
}

function showView(status) {
  $('filters').elements.status.value = status;
  page = 1;
  markView();
  refreshQuietly();
}

/** Keeps the side menu in step with the status filter. */
function markView() {
  const status = $('filters').elements.status.value;
  for (const button of $('views').querySelectorAll('[data-status]')) {
    const current = button.dataset.status === status;
    button.setAttribute('aria-current', current);
    if (current) $('where').textContent = button.firstChild.textContent.trim();
  }
}

async function refresh() {
  const query = new URLSearchParams([...new FormData($('filters')), ['page', page]].filter(([, value]) => value));
  const wanted = selected;
  const [metrics, list, detail] = await Promise.all([
    api('ops/metrics'), api(`ops/shipments?${query}`), wanted && api(`ops/shipments/${encodeURIComponent(wanted)}`),
  ]);
  $('login').hidden = true;
  $('console').hidden = false;
  drawMetrics(metrics);
  drawList(list);
  if (detail && wanted === selected) drawDetail(detail);
}
const refreshQuietly = () => refresh().then(() => synced(true), (error) => {
  $('notice').textContent = error.message;
  synced(false);
});
function synced(ok) {
  $('synced').className = `synced ${ok ? '' : 'behind'}`;
  $('synced').textContent = ok ? `Updated ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Not updated';
}

$('loginForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const error = event.target.querySelector('.error');
  error.hidden = true;
  try {
    await api('login', 'POST', { password: event.target.elements.password.value });
    $('notice').textContent = '';
    await refresh();
  } catch (problem) {
    error.textContent = problem.message;
    error.hidden = false;
  }
});

let typing;
$('filters').addEventListener('input', () => {
  clearTimeout(typing);
  markView();
  typing = setTimeout(() => { page = 1; refreshQuietly(); }, 250);
});
$('filters').addEventListener('submit', (event) => event.preventDefault());
$('previous').addEventListener('click', () => { page--; refreshQuietly(); });
$('next').addEventListener('click', () => { page++; refreshQuietly(); });
$('contactNext').addEventListener('click', (event) => act(event.target, async () => {
  const { contacted } = await api('ops/contact-next', 'POST');
  $('notice').textContent = `Started ${contacted} chats.`;
}));

// Brand rules

let policies = {};
const form = $('rulesForm').elements;
function fillRules() {
  const policy = policies[form.brand.value] ?? { tone: 'formal', languages: Object.keys(LANGUAGE), allowPrepaid: true, allowCancel: true };
  form.tone.value = policy.tone;
  form.allowPrepaid.checked = policy.allowPrepaid;
  form.allowCancel.checked = policy.allowCancel;
  for (const box of form.languages) box.checked = policy.languages.includes(box.value);
}
form.brand.addEventListener('change', fillRules);
$('brandRules').addEventListener('click', (event) => act(event.target, async () => {
  policies = await api('ops/brands');
  form.brand.replaceChildren(...[...$('filters').elements.brand.options].slice(1).map((option) => el('option', { textContent: option.value })));
  fillRules();
  $('rules').showModal();
}));
$('rules').addEventListener('close', () => {
  if ($('rules').returnValue !== 'save') return;
  act($('brandRules'), async () => {
    await api(`ops/brands/${encodeURIComponent(form.brand.value)}`, 'PUT', {
      tone: form.tone.value,
      allowPrepaid: form.allowPrepaid.checked,
      allowCancel: form.allowCancel.checked,
      languages: [...form.languages].filter((box) => box.checked).map((box) => box.value),
    });
    $('notice').textContent = `Saved the rules for ${form.brand.value}.`;
  });
});

$('views').addEventListener('click', ({ target }) => {
  const button = target.closest('[data-status]');
  if (button) showView(button.dataset.status);
});

markView();
refreshQuietly();
setInterval(() => document.hidden || $('console').hidden || refreshQuietly(), REFRESH_MS);
