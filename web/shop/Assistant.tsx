/** The chat panel. It helps with shopping, and shows the real rescue chat after a delivery fails. */

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { priceCart, productById, searchProducts, type Product } from '../../src/catalogue';
import type { OrderStatus } from '../../src/orders';
import { add } from './Added';
import { readCommand } from './commands';
import { Icon, Photo } from './media';
import { addToCart, call, canAdd, clearCart, loadOffer, onSale, setCode, setQty, useShop } from './store';

const CHIPS = ["Men's shirts under ₹600", 'Something for a beach trip', 'Show my cart', 'Where is my order?'];
const POLL_MS = 4000;

interface ShopMessage { mine?: boolean; text: string; products?: Product[]; link?: [string, string] }
interface ChatMessage { sender: 'agent' | 'customer' | 'ops'; text: string; at: number }

const HELLO: ShopMessage = { text: "Hi! I'm Shopi, your shopping assistant. Tell me what you're looking for. I can also change your cart, find a coupon, or tell you where your order is." };

const found = (products: Product[]): ShopMessage =>
  ({ text: products.length === 1 ? 'I found this one:' : `Here are ${products.length} matches:`, products });

/** Clear wishes are answered at once. The language model reads the others, such as "something for a beach wedding". */
async function answer(text: string): Promise<ShopMessage> {
  const quick = searchProducts(text).filter((product) => canAdd(product)).slice(0, 4);
  if (quick.length) return found(quick);
  const { ids } = await call<{ ids: string[] }>('ask', { text }).catch(() => ({ ids: [] }));
  if (ids.length) return found(ids.map((id) => productById(id)!));
  return { text: "I couldn't find a match. Tell me what it is for, or try a product and a price, such as “jeans under ₹1500”." };
}

const ORDER: Record<OrderStatus, string> = { new: 'is being packed', packed: 'is packed', shipped: 'is out for delivery', delivered: 'was delivered', failed: 'could not be delivered yet', returned: 'went back to the shop', cancelled: 'was cancelled' };

/** Does what the shopper asked for, or returns null when it is a product search. */
async function act(text: string, shown: Product[], { cart, orders }: ReturnType<typeof useShop>): Promise<ShopMessage | null> {
  const inIt = cart.map(({ id }) => productById(id)!);
  const command = readCommand(text, onSale(), shown, inIt);
  if (!command) return null;
  if (command.do === 'add' || command.do === 'remove') {
    const [product, ...others] = command.products;
    if (!product) return { text: command.do === 'add' ? 'Which product should I add? Please tell me its name.' : 'I could not find that in your cart.' };
    if (others.length) return command.products.length > 6 ? { text: 'Several products fit. Please tell me the full name.' } : { text: 'Which one do you mean?', products: command.products.slice(0, 4) };
    if (command.do === 'remove') {
      setQty(product.id, 0);
      return { text: `I took the ${product.name} out of your cart.` };
    }
    return addToCart(product.id) ? { text: `I added the ${product.name} to your cart. Say “checkout” when you are ready.` } : { text: `Sorry, there is no more ${product.name} to add.` };
  }
  if (command.do === 'orders') {
    const last = orders[0];
    if (!last) return { text: 'You have no orders yet.' };
    return { text: `Your order ${last.id} ${ORDER[last.status]}.${last.chat ? ' You can fix the delivery in the chat on its page.' : ''}`, link: ['Open the order', `#/order/${last.id}`] };
  }
  if (command.do === 'offer') {
    const { offer } = await loadOffer().catch(() => ({ offer: null }));
    if (!offer) return { text: 'There is no coupon for you right now.' };
    setCode(offer.code);
    return { text: `Yes! ${offer.text} I have put the code in for you.`, products: [productById(offer.product)!] };
  }
  if (!cart.length) return { text: 'Your cart is empty.' };
  if (command.do === 'clear') {
    clearCart();
    return { text: 'Your cart is empty now.' };
  }
  const { total } = priceCart(cart);
  const list = cart.map(({ id, qty }) => `${productById(id)!.name} × ${qty}`).join(', ');
  return { text: command.do === 'show' ? `In your cart: ${list}. Total ₹${total} with delivery.` : `Ready to order: ${list}. Total ₹${total}, paid in cash on delivery. Please check it and place the order yourself.`, link: ['Go to checkout', '#/checkout'] };
}

function Compose({ placeholder, busy, onSend }: { placeholder: string; busy?: boolean; onSend: (text: string) => void }) {
  const [text, setText] = useState('');
  function send(event: FormEvent) {
    event.preventDefault();
    if (!text.trim() || busy) return;
    onSend(text.trim());
    setText('');
  }
  return (
    <form className="ask" onSubmit={send}>
      <input value={text} onChange={(event) => setText(event.target.value)} placeholder={placeholder} aria-label="Message" maxLength={1000} autoComplete="off" />
      <button disabled={busy || !text.trim()}>Send</button>
    </form>
  );
}

function useScrollDown(changed: unknown) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (end.current) end.current.scrollTop = end.current.scrollHeight;
  }, [changed]);
  return end;
}

function ShoppingChat({ onOpen }: { onOpen: (id: string) => void }) {
  const shop = useShop();
  const [messages, setMessages] = useState([HELLO]);
  const [busy, setBusy] = useState(false);
  const box = useScrollDown(`${messages.length}${busy}`);
  async function ask(text: string) {
    if (busy) return;
    setMessages((old) => [...old, { mine: true, text }]);
    setBusy(true);
    const shown = messages.findLast(({ products }) => products)?.products ?? [];
    const reply = (await act(text, shown, shop)) ?? (await answer(text));
    setMessages((old) => [...old, reply]);
    setBusy(false);
  }
  useEffect(() => { // Other pages of the shop send a question with `dispatchEvent(new CustomEvent('ask-shopi', { detail: question }))`.
    const asked = (event: Event) => { ask((event as CustomEvent<string>).detail); };
    addEventListener('ask-shopi', asked);
    return () => removeEventListener('ask-shopi', asked);
  });
  return (
    <>
      <div className="talk" ref={box} aria-live="polite">
        {messages.map((message, index) => (
          <div key={index} className={`say ${message.mine ? 'mine' : ''}`}>
            {message.text}
            {message.link && <a className="say-link" href={message.link[1]}>{message.link[0]}</a>}
            {message.products?.map((product) => (
              <div className="found" data-item key={product.id}>
                <button className="found-open" onClick={() => onOpen(product.id)}>
                  <Photo product={product} sizes="48px" />
                  <span>{product.name}<b>₹{product.price}</b></span>
                </button>
                <button className="found-add" onClick={(event) => add(product.id, event.currentTarget)} aria-label={`Add ${product.name} to cart`}>Add</button>
              </div>
            ))}
          </div>
        ))}
        {busy && <div className="say quiet typing" aria-label="Typing"><i /><i /><i /></div>}
      </div>
      <div className="chips">{CHIPS.map((chip) => <button key={chip} onClick={() => ask(chip)}>{chip}</button>)}</div>
      <Compose placeholder="Ask Shopi about products or price" busy={busy} onSend={ask} />
    </>
  );
}

function DeliveryChat({ id }: { id: string }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sending, setSending] = useState('');
  const [problem, setProblem] = useState('');
  const busy = useRef(false);
  const box = useScrollDown(`${messages.length}${sending}`);

  async function refresh() {
    const response = await fetch(`/api/chat/${id}`).catch(() => null);
    if (busy.current) return;
    if (response?.status === 404) return setProblem('This chat is no longer available.');
    if (response?.ok) setMessages(((await response.json()) as { messages: ChatMessage[] }).messages);
  }
  useEffect(() => {
    refresh();
    const timer = setInterval(() => document.hidden || busy.current || refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [id]);

  async function send(text: string) {
    busy.current = true;
    setSending(text);
    setProblem('');
    const response = await fetch(`/api/chat/${id}/messages`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }),
    }).catch(() => null);
    busy.current = false;
    await refresh();
    setSending('');
    if (!response?.ok) setProblem('Not sent. Please try again.');
  }

  return (
    <>
      <div className="talk" ref={box} aria-live="polite">
        {messages.map((message, index) => (
          <div key={index} className={`say ${message.sender === 'customer' ? 'mine' : ''}`}>
            {message.sender === 'ops' && <small>Dellivery team</small>}
            {message.text}
          </div>
        ))}
        {sending && <><div className="say mine">{sending}</div><div className="say quiet typing" aria-label="Typing"><i /><i /><i /></div></>}
        {problem && <p className="talk-problem" role="alert">{problem}</p>}
      </div>
      <Compose placeholder="Reply in any of the four languages" busy={!!sending} onSend={send} />
    </>
  );
}

export function Assistant({ open, chat, onToggle, onProduct, onShopping }: {
  open: boolean; chat: string | null; onToggle: () => void; onProduct: (id: string) => void; onShopping: () => void;
}) {
  if (!open) return <button className="ask-open" onClick={onToggle}><Icon name="spark" /> Ask Shopi</button>;
  return (
    <section className="assistant" aria-label="Shopi assistant">
      <header>
        <span className="assistant-logo"><Icon name={chat ? 'truck' : 'spark'} /></span>
        <div>
          <strong>{chat ? 'Dellivery' : 'Shopi'}</strong> <em>{chat ? 'AI agent' : 'Assistant'}</em>
          <p>{chat ? 'About your failed delivery' : 'Finds products in our catalogue'}</p>
        </div>
        {chat && <button onClick={onShopping}>Shop</button>}
        <button onClick={onToggle} aria-label="Close the assistant"><Icon name="close" /></button>
      </header>
      {chat ? <DeliveryChat key={chat} id={chat} /> : <ShoppingChat onOpen={onProduct} />}
    </section>
  );
}
