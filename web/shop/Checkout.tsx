/** Two steps with their own addresses, so that the back button works: your details, then check and pay. */

import { useEffect, useRef, useState } from 'react';
import { priceCart, type CartLine } from '../../src/catalogue';
import { say } from './Added';
import { Bar } from './Bar';
import { Empty } from './cards';
import { canSend, phoneText } from './details';
import { DetailsForm } from './DetailsForm';
import { Icon } from './media';
import { rupees } from './names';
import { arrivalText } from './places';
import { go } from './route';
import { forgetDetails, loadProducts, mayPayCash, onSale, placeOrder, reachCheckout, useShop } from './store';
import { CostRows, CouponBox, OrderLines, Steps, Totals, useCoupon } from './Summary';
import { Window } from './Window';

/** Stands in for a payment page. It has no fields, so nobody can type a real card number. */
function TestPayment({ total, busy, onPaid, onClose }: { total: number; busy: boolean; onPaid: () => void; onClose: () => void }) {
  const [failed, setFailed] = useState(false);
  return (
    <Window title="Test payment" onClose={onClose}>
      <p className="pay-total">{rupees(total)}</p>
      <p>This is a test page. No real money moves, and it never asks for a card number.</p>
      {failed && <p className="problem" role="alert">The payment did not work. Nothing was ordered, and your cart is still here. Try again, or close this and choose cash on delivery.</p>}
      <button className="solid" disabled={busy} onClick={onPaid}>{busy ? 'Placing your order…' : `Pay ${rupees(total)} (test)`}</button>
      <button className="outline" disabled={busy} onClick={() => setFailed(true)}>Let it fail</button>
    </Window>
  );
}

const WAYS = [
  { way: 'cash', icon: 'cash', title: 'Cash on delivery', text: 'Pay the courier when it arrives. Handling the cash costs ₹15.' },
  { way: 'online', icon: 'lock', title: 'Pay now (test mode)', text: 'Nothing to pay at the door, and no fee. No real money moves.' },
] as const;

function Pay({ cart }: { cart: CartLine[] }) {
  const { details } = useShop();
  const coupon = useCoupon();
  const [chosen, setWay] = useState<'cash' | 'online'>('cash');
  const [noCash, setNoCash] = useState(false);
  const [paying, setPaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const city = details?.city;
  useEffect(() => { if (city) mayPayCash(city).then((allowed) => setNoCash(!allowed), () => {}); }, [city]); // The server checks it again.
  if (!canSend(details)) return null;
  const way = noCash ? 'online' : chosen;
  const cost = { ...priceCart(cart, onSale(), () => coupon.coupon?.discount ?? 0, way === 'online'), coupon: coupon.coupon?.code };
  async function order() {
    const { confirmed, ...to } = details!;
    setBusy(true);
    setError('');
    try {
      go(`order/${(await placeOrder(cart, to, way === 'online')).id}`);
    } catch (problem) {
      setError((problem as Error).message);
      setBusy(false);
      setPaying(false);
      loadProducts().catch(() => {}); // The price or the stock may have changed.
    }
  }
  return (
    <div className="checkout">
      <div>
        <section className="panel">
          <h1>Check and pay</h1>
          <div className="send-to">
            <Icon name="pin" />
            <p><b>{details.name}</b>{details.address}, {details.city} {details.pincode}<br />{phoneText(details.phone)}{details.email && `, ${details.email}`}</p>
            <a className="plain" href="#/checkout" aria-label="Change your details">Change</a>
          </div>
          <div className="send-to"><Icon name="truck" /><p><b>Arrives {arrivalText(details.pincode!, Date.now())}</b>An estimate. This is a demo shop, so no parcel is really sent.</p></div>
        </section>
        <section className="panel">
          <h2>Products</h2>
          <OrderLines lines={cart} />
          <a className="plain" href="#/cart">Change the cart</a>
        </section>
        <fieldset className="ways">
          <legend>How do you want to pay?</legend>
          {WAYS.map((one) => (
            <label key={one.way}><input type="radio" name="way" checked={way === one.way} disabled={noCash && one.way === 'cash'} onChange={() => setWay(one.way)} /><Icon name={one.icon} /><span><b>{one.title}</b>{noCash && one.way === 'cash' ? `Not possible in ${city}. Please pay now.` : one.text}</span></label>
          ))}
        </fieldset>
      </div>
      <Totals cost={cost}>
        <CouponBox {...coupon} />
        <Bar label="Total" price={cost.total}><button className="solid" disabled={busy} onClick={() => (way === 'cash' ? order() : setPaying(true))}>{way === 'online' ? 'Go to the test payment' : busy ? 'Placing your order…' : 'Place order'}</button></Bar>
        {error && <p className="problem" role="alert">{error}</p>}
      </Totals>
      {paying && <TestPayment total={cost.total} busy={busy} onPaid={order} onClose={() => setPaying(false)} />}
    </div>
  );
}

function YourDetails({ cart, whatsapp }: { cart: CartLine[]; whatsapp: string | null }) {
  const { details } = useShop();
  const { coupon } = useCoupon();
  return (
    <div className="checkout">
      <section className="panel">
        <h1>Your details</h1>
        <DetailsForm key={String(!details)} button="Go to payment" whatsapp={whatsapp} onSaved={() => go('checkout/pay')} />
        {details && <button className="plain" onClick={() => forgetDetails().then(() => say('Your details are deleted'), (problem: Error) => say(problem.message))}>Delete my details</button>}
      </section>
      <section className="panel totals" aria-label="Your order">
        <h2>Your order</h2>
        <OrderLines lines={cart} />
        <CostRows cost={{ ...priceCart(cart, onSale(), () => coupon?.discount ?? 0), coupon: coupon?.code }} />
      </section>
    </div>
  );
}

export function Checkout({ step, whatsapp }: { step: string; whatsapp: string | null }) {
  const { cart: now, details } = useShop();
  const last = useRef(now);
  const cart = now.length ? now : last.current; // An order empties the cart a moment before its page opens.
  const ready = canSend(details);
  useEffect(() => { last.current = cart; }, [cart]);
  useEffect(() => { if (cart.length) reachCheckout(); }, []);
  useEffect(() => { if (step === 'pay' && !ready) location.replace('#/checkout'); }, [step, ready]);
  if (!cart.length) return <Empty title="Your cart is empty"><p>Add a product, then come back here to order it.</p><a className="solid" href="#/c/all">See all products</a></Empty>;
  return <><Steps at={step === 'pay' ? 2 : 1} />{step === 'pay' ? <Pay cart={cart} /> : <YourDetails cart={cart} whatsapp={whatsapp} />}</>;
}
