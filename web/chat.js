// The chat id is after the # so it never reaches server logs as part of the page address.
const url = `/api/chat/${location.hash.slice(1)}`;
const box = document.getElementById('messages');
const input = document.getElementById('text');
let shown = '';
let sending = null;

const time = (at) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

function draw(messages) {
  const key = JSON.stringify(messages);
  if (key === shown) return;
  shown = key;
  const known = box.querySelectorAll('.message:not(.typing)').length;
  box.replaceChildren(...messages.map((message, index) => {
    const item = document.createElement('div');
    item.className = `message ${message.sender === 'customer' ? 'mine' : ''} ${index >= known ? 'new' : ''}`;
    item.textContent = message.text;
    const small = document.createElement('small');
    small.textContent = time(message.at);
    item.append(small);
    return item;
  }));
  if (sending) box.append(Object.assign(document.createElement('div'), { className: 'message typing', textContent: 'Typing…' }));
  box.scrollTop = box.scrollHeight;
}

async function refresh() {
  if (sending) return;
  const response = await fetch(url).catch(() => null);
  if (sending || !response) return;
  if (response.status === 404) {
    document.getElementById('about').textContent = 'This chat link is not valid.';
    document.getElementById('compose').hidden = true;
    return;
  }
  if (!response.ok) return;
  const chat = await response.json();
  document.getElementById('about').textContent = `About your ${chat.brand} order`;
  draw(chat.messages);
}

document.getElementById('compose').addEventListener('submit', async (event) => {
  event.preventDefault();
  const text = input.value.trim();
  if (!text || sending) return;
  sending = text;
  input.value = '';
  draw([...JSON.parse(shown || '[]'), { sender: 'customer', text, at: Date.now() }]);
  const response = await fetch(`${url}/messages`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }),
  }).catch(() => null);
  sending = null;
  shown = '';
  if (!response?.ok) input.value = text;
  await refresh();
  if (!response?.ok) document.getElementById('about').textContent = 'Not sent. Please try again.';
  input.focus();
});

refresh();
setInterval(() => document.hidden || refresh(), 4000);
