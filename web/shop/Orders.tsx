import { useEffect, useState } from 'react';
import type { Agreed } from '../../src/orders';
import { mayReturn, RETURN_DAYS, RETURN_REASONS, type ReturnReason } from '../../src/returns';
import { say } from './Added';
import { agreedText, newDay } from './agreed';
import { callMe } from './Call';
import { Empty, Shelf } from './cards';
import { nameOf } from './cart';
import { phoneText } from './details';
import { bestSellers } from './find';
import { Icon, Photo } from './media';
import { BAD, day, dayAndTime, plural, rupees, STEP } from './names';
import { arrivalText } from './places';
import { FailForm } from './Rescue';
import { go } from './route';
import { addToCart, askReturn, cancelOrder, failOrder, onSale, refreshOrder, useShop, type MyOrder } from './store';
import { OrderLines, Totals } from './Summary';
import { Window } from './Window';

const PROGRESS: Record<string, string> = {
  open: 'Delivery failed. We are fixing it with you in chat',
  resolved: 'Fixed. The courier has your update',
  closed: 'Chat closed',
  needs_ops: 'A person from Dellivery is helping you',
  opted_out: 'You asked us to stop messaging',
};
/** What normally comes after the last step. */
const AHEAD: Partial<Record<MyOrder['status'], MyOrder['status'][]>> = { new: ['packed', 'shipped', 'delivered'], packed: ['shipped', 'delivered'], shipped: ['delivered'] };
const POLL_MS = 5000;

/** Runs now and then again and again, but not while the page is hidden. */
function usePoll(read: () => void, about: unknown) {
  useEffect(() => {
    read();
    const timer = setInterval(() => document.hidden || read(), POLL_MS);
    return () => clearInterval(timer);
  }, [about]);
}

/** `over` means that nothing is left to talk about. */
interface Rescue { status: string; agreed?: Agreed; over?: boolean }
function useRescue(chat: string | null) {
  const [rescue, setRescue] = useState<Rescue>({ status: '' });
  usePoll(async () => {
    const response = chat && (await fetch(`/api/chat/${chat}`).catch(() => null));
    if (response && response.ok) setRescue((await response.json()) as Rescue);
  }, chat);
  return rescue;
}

function Timeline({ order, rescue: { status, agreed } }: { order: MyOrder; rescue: Rescue }) {
  const outcome = agreed && agreedText(agreed);
  return (
    <ol className="track" aria-label="Where your order is">
      {order.history.map((step, index) => (
        <li key={index} className={BAD.includes(step.status) ? 'bad' : 'done'}>{STEP[step.status]}<small>{dayAndTime(step.at)}{step.status === 'failed' && order.awb && `, tracking number ${order.awb}`}</small></li>
      ))}
      {order.status === 'failed' && <li className={status === 'resolved' ? 'done' : 'now'}>{outcome || PROGRESS[status] || 'Checking…'}{outcome && <small>{PROGRESS[status]}</small>}</li>}
      {order.returning && <li className="now">You asked for a return. The shop will arrange it</li>}
      {AHEAD[order.status]?.map((status, index) => <li key={status} className={index ? 'ahead' : 'now'}>{!index && status === 'packed' ? 'The shop is packing your order' : !index && status === 'shipped' ? 'Waiting for the courier' : STEP[status]}</li>)}
    </ol>
  );
}

/** Asks once more before an order is cancelled. */
function CancelWindow({ order, onClose }: { order: MyOrder; onClose: () => void }) {
  const [problem, setProblem] = useState('');
  const cancel = () => cancelOrder(order.id).then(() => { say('Your order is cancelled'); onClose(); }, (error: Error) => setProblem(error.message));
  return (
    <Window title="Cancel this order?" onClose={onClose}>
      <p>The shop then does not pack it. {order.paid ? 'You paid in test mode, so there is no money to give back.' : 'You have not paid anything yet.'}</p>
      <div className="buttons"><button className="solid danger" onClick={cancel}>Yes, cancel it</button><button className="outline" onClick={(event) => event.currentTarget.closest('dialog')!.close()}>Keep my order</button></div>
      {problem && <p className="problem" role="alert">{problem}</p>}
    </Window>
  );
}

function ReturnWindow({ order, onClose }: { order: MyOrder; onClose: () => void }) {
  const [reason, setReason] = useState<ReturnReason | ''>('');
  const [problem, setProblem] = useState('');
  const ask = () => (reason ? askReturn(order.id, reason).then(() => { say('The shop has your request'); onClose(); }, (error: Error) => setProblem(error.message)) : setProblem('Please choose a reason.'));
  return (
    <Window title="Send something back" onClose={onClose}>
      <p>Tell us why. The shop then arranges the return with you.</p>
      <div className="reasons" role="radiogroup" aria-label="Reason">
        {Object.entries(RETURN_REASONS).map(([code, text]) => <label key={code}><input type="radio" name="reason" checked={reason === code} onChange={() => { setReason(code as ReturnReason); setProblem(''); }} /><span>{text}</span></label>)}
      </div>
      <button className="solid" onClick={ask}>Ask for a return</button>
      {problem && <p className="problem" role="alert">{problem}</p>}
    </Window>
  );
}

/** Puts everything that is still for sale into the cart again. */
function orderAgain({ lines }: MyOrder) {
  const added = lines.filter(({ id, size }) => addToCart(id, size)).length;
  say(added === lines.length ? 'Everything is in your cart' : added ? `${added} of ${lines.length} products are in your cart. The others are sold out` : 'These products are sold out');
  if (added) go('cart');
}

/** An order that was made in another browser can be read here, but only its own browser may change it. */
export function OrderPage({ id, whatsapp, onChat, onAsk }: { id: string; whatsapp: string | null; onChat: (id: string) => void; onAsk: (question: string) => void }) {
  const { orders, news } = useShop();
  const mine = orders.find((one) => one.id === id);
  const [found, setFound] = useState<MyOrder>();
  const [missing, setMissing] = useState(false);
  const [open, setOpen] = useState<'cancel' | 'return' | null>(null);
  usePoll(() => { refreshOrder(id).then(setFound, () => setMissing(true)); }, id); // The merchant moves the order along in the dashboard.
  const order = mine ?? found;
  const rescue = useRescue(order?.chat ?? null);
  const [opened] = useState(Date.now);
  if (!order) return missing ? <Empty title="We cannot find this order"><p>Please check the number in the address.</p><a className="solid" href="#/orders">Your orders</a></Empty> : <p className="wait" role="status">Loading your order…</p>;

  const { status, to } = order;
  const waiting = ['new', 'packed', 'shipped'].includes(status);
  const again = order.history.some((step) => step.status === 'failed');
  const arrives = again ? rescue.agreed && newDay(rescue.agreed) : to?.pincode && arrivalText(to.pincode, order.at);
  const justPlaced = waiting && opened - order.at < 8000;
  return (
    <div className="checkout">
      <div>
        <section className="panel">
          {justPlaced && <p className="placed" role="status"><svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="22" /><path d="M14 25l7 7 14-15" /></svg> Thank you. Your order is placed.</p>}
          <h1>Order {order.id}</h1>
          <p className="note">Placed on {dayAndTime(order.at)}. {order.paid || rescue.agreed?.online ? 'Paid online, nothing to pay at the door.' : waiting ? `Please have ${rupees(order.total)} in cash ready.` : 'Cash on delivery.'}</p>
          {waiting && arrives && <p className="arrives"><Icon name="truck" /> Arrives <b>{arrives}</b> {again ? '(agreed with you)' : '(an estimate)'}</p>}
          {mine && !to && status === 'failed' && !rescue.over && <p className="arrives long"><Icon name="chat" /> This is a test order. Answer the agent in the chat, and watch this page change.</p>}
          <Timeline order={order} rescue={rescue} />
          {order.chat && (
            <div className="buttons">
              <button className="solid" onClick={() => onChat(order.chat!)}><Icon name="chat" /> Open the chat</button>
              {rescue.over === false && <button className="outline" onClick={() => callMe(order.chat!)}><Icon name="phone" /> Talk instead of typing</button>}
            </div>
          )}
        </section>
        {whatsapp && mine && waiting && (
          <section className={`panel news ${news ? 'wanted' : ''}`}>
            <Icon name="chat" />
            <p><b>{news ? 'One more step for news on WhatsApp' : 'Get news about this order on WhatsApp'}</b>WhatsApp opens with a ready message. Send it, and the shop answers there.</p>
            <a className={news ? 'solid' : 'outline'} href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(`Send me news about order ${order.id}`)}`} target="_blank" rel="noopener">Open WhatsApp</a>
          </section>
        )}
        <section className="panel">
          <h2>Products</h2>
          <OrderLines lines={order.lines} />
          {status === 'delivered' && mine && <p className="note">Happy with it, or not? Open a product and write a review, so that others know.</p>}
        </section>
        {to && (
          <section className="panel">
            <h2>Delivery address</h2>
            <p>{to.name}<br />{to.address}<br />{to.city} {to.pincode}<br />{phoneText(to.phone)}</p>
          </section>
        )}
      </div>
      <div>
        <Totals cost={order} />
        <section className="panel help">
          <h2>What do you want to do?</h2>
          {mine && status === 'new' && <button onClick={() => setOpen('cancel')}><Icon name="close" /> Cancel this order</button>}
          {mine && !order.returning && mayReturn(order, Date.now()) && <button onClick={() => setOpen('return')}><Icon name="back" /> Send something back<small>Until {day(order.history.at(-1)!.at + RETURN_DAYS * 86_400_000)}</small></button>}
          <button onClick={() => orderAgain(order)}><Icon name="bag" /> Order this again</button>
          <a href={`#/invoice/${order.id}`}><Icon name="print" /> See the invoice</a>
          <button onClick={() => onAsk('Where is my order?')}><Icon name="spark" /> Get help from Shopi</button>
        </section>
        {mine && waiting && (
          <section className="panel">
            <FailForm title="Demo: what if the delivery fails?" paid={!!order.paid} onFail={async (reason, language) => onChat((await failOrder(order.id, reason, language)).chat!)} />
          </section>
        )}
      </div>
      {open === 'cancel' && <CancelWindow order={order} onClose={() => setOpen(null)} />}
      {open === 'return' && <ReturnWindow order={order} onClose={() => setOpen(null)} />}
    </div>
  );
}

export function OrderList({ most }: { most?: number }) {
  const { orders } = useShop();
  return (
    <ul className="orders">
      {orders.slice(0, most).map((order) => (
        <li key={order.id}>
          <a href={`#/order/${order.id}`}>
            <span className="order-photos">{order.lines.slice(0, 3).map(({ id, size }) => <Photo key={`${id} ${size}`} product={{ id }} sizes="48px" />)}</span>
            <span><b>{order.lines.map(nameOf).join(', ')}</b><small>{order.id}, {day(order.at)}, {plural(order.lines.reduce((sum, { qty }) => sum + qty, 0), 'piece')}</small></span>
            <em className={BAD.includes(order.status) ? 'bad' : ''}>{STEP[order.status]}</em>
            <b>{rupees(order.total)}</b>
          </a>
        </li>
      ))}
    </ul>
  );
}

export function Orders() {
  const { orders } = useShop();
  useEffect(() => { orders.slice(0, 5).forEach(({ id }) => { refreshOrder(id).catch(() => {}); }); }, []);
  if (!orders.length) return <Empty title="No orders yet"><p>Orders that you place in this browser appear here.</p><a className="solid" href="#/c/all">Start shopping</a></Empty>;
  return (
    <>
      <section className="panel"><h1>Your orders</h1><OrderList /></section>
      <Shelf title="Best sellers" products={bestSellers(onSale())} />
    </>
  );
}
