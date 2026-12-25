/** What is being bought and what it costs. The cart, the checkout and the orders use the same parts. */

import { useEffect, useState, type ReactNode } from 'react';
import { productById, sizesOf, type CartLine } from '../../src/catalogue';
import type { ShopOrder } from '../../src/orders';
import { lineKey, nameOf, needsSize, pieces } from './cart';
import { Stock } from './cards';
import { Icon, Photo } from './media';
import { rearrange } from './motion';
import { FREE_FROM, plural, rupees } from './names';
import { canAdd, setCode, setQty, setSize, toggleSaved, tryCode, useShop, type Coupon } from './store';
import './buying.css';

const STEPS = [['Cart', '#/cart'], ['Your details', '#/checkout'], ['Check and pay', '#/checkout/pay']];
/** Steps that are done are links back to them. */
export function Steps({ at }: { at: number }) {
  return (
    <ol className="progress" aria-label="Steps to order">
      {STEPS.map(([step, link], index) => (
        <li key={step} className={index < at ? 'done' : ''} aria-current={index === at ? 'step' : undefined}><i>{index < at ? <Icon name="check" /> : index + 1}</i>{index < at ? <a href={link}>{step}</a> : step}</li>
      ))}
    </ol>
  );
}

type Cost = Pick<ShopOrder, 'subtotal' | 'discount' | 'coupon' | 'shipping' | 'codFee' | 'total' | 'paid'>;
export function CostRows({ cost: { subtotal, discount, coupon, shipping, codFee, total, paid } }: { cost: Cost }) {
  return (
    <>
      <p><span>Products</span><span>{rupees(subtotal)}</span></p>
      {!!discount && <p className="saving"><span>Discount{coupon && ` (${coupon})`}</span><span>−{rupees(discount)}</span></p>}
      <p><span>Delivery</span><span>{shipping ? rupees(shipping) : 'Free'}</span></p>
      {codFee > 0 && <p><span>Cash handling</span><span>{rupees(codFee)}</span></p>}
      <p className="total"><span>Total</span><b className="tick" key={total}>{rupees(total)}</b></p>
      {paid && <p className="saving">Paid online, nothing to pay at the door</p>}
    </>
  );
}
export function Totals({ cost, children }: { cost: Cost; children?: ReactNode }) {
  return <section className="panel totals" aria-label="Price"><h2>Price</h2><CostRows cost={cost} />{children}</section>;
}

/** How much is missing for free delivery. */
export function FreeDelivery({ subtotal }: { subtotal: number }) {
  const missing = FREE_FROM - subtotal;
  return (
    <div className="free-delivery">
      <p role="status"><Icon name="truck" /> {missing > 0 ? <span>Add <b>{rupees(missing)}</b> more for free delivery</span> : <b>You get free delivery</b>}</p>
      <i><i style={{ width: `${Math.min(100, (subtotal / FREE_FROM) * 100)}%` }} /></i>
    </div>
  );
}

/** Lines that can be changed. `asked` marks the ones that still need a size. */
export function CartLines({ asked }: { asked: boolean }) {
  const { cart, saved } = useShop();
  const drop = (line: CartLine) => rearrange(() => setQty(line.id, 0, line.size));
  return (
    <ul className="lines">
      {cart.map((line) => {
        const { id, qty, size } = line;
        const product = productById(id)!;
        const sizes = sizesOf(product);
        const key = lineKey(line);
        return (
          <li key={key} data-move={key}>
            <a href={`#/p/${id}`} tabIndex={-1} aria-hidden="true"><Photo product={product} sizes="84px" /></a>
            <div>
              <a className="name" href={`#/p/${id}`}>{product.name}</a>
              <small>{rupees(product.price)} each</small> <Stock product={product} />
              {sizes.length > 0 && (
                <label className="line-size">Size
                  <select value={size ?? ''} aria-invalid={asked && !size} onChange={(event) => rearrange(() => setSize(line, event.target.value))}>
                    {!size && <option value="" disabled>Choose</option>}
                    {sizes.map((one) => <option key={one}>{one}</option>)}
                  </select>
                </label>
              )}
              {needsSize(line) && <p className={asked ? 'problem' : 'note'} role={asked ? 'alert' : undefined}>Please choose a size.</p>}
              <div className="line-actions">
                {!saved.includes(id) && <button className="plain" onClick={() => { toggleSaved(id); drop(line); }} aria-label={`Save ${product.name} for later`}>Save for later</button>}
                <button className="plain" onClick={() => drop(line)} aria-label={`Remove ${product.name}`}>Remove</button>
              </div>
            </div>
            <span className="qty">
              <button onClick={() => (qty > 1 ? setQty(id, qty - 1, size) : drop(line))} aria-label={`One less ${product.name}`}>−</button>
              <span className="tick" key={qty} role="status">{qty}</span>
              <button onClick={() => setQty(id, qty + 1, size)} disabled={!canAdd(product, pieces(cart, id) + 1)} aria-label={`One more ${product.name}`}>+</button>
            </span>
            <b>{rupees(product.price * qty)}</b>
          </li>
        );
      })}
    </ul>
  );
}

/** Lines to read. A placed order keeps the price it was bought at. */
export function OrderLines({ lines }: { lines: (CartLine & { price?: number; name?: string })[] }) {
  return (
    <ul className="lines read">
      {lines.map((line) => (
        <li key={lineKey(line)}>
          <Photo product={line} sizes="60px" />
          <div><a className="name" href={`#/p/${line.id}`}>{nameOf(line)}</a><small>{[line.size && `Size ${line.size}`, plural(line.qty, 'piece')].filter(Boolean).join(', ')}</small></div>
          <b>{rupees((line.price ?? productById(line.id)!.price) * line.qty)}</b>
        </li>
      ))}
    </ul>
  );
}

/** Checks the code again whenever the cart changes. */
export function useCoupon() {
  const { cart, code } = useShop();
  const [coupon, setCoupon] = useState<Coupon | null>(null);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    let current = true;
    if (!code || !cart.length) return setCoupon(null);
    tryCode(code).then((found) => {
      if (!current) return;
      setCoupon(found);
      setProblem('');
    }, (error: Error) => {
      if (!current) return;
      setCoupon(null);
      setProblem(error.message);
      setCode('');
    });
    return () => { current = false; };
  }, [cart, code]);
  return { coupon, problem };
}

export function CouponBox({ coupon, problem }: ReturnType<typeof useCoupon>) {
  const [typed, setTyped] = useState('');
  if (coupon) {
    return <div className="coupon"><p><span><Icon name="check" /> {coupon.code}: {coupon.percent}% off</span><button className="plain" onClick={() => setCode('')}>Remove</button></p>{coupon.without.length > 0 && <small>Not on: {coupon.without.join(', ')}</small>}</div>;
  }
  return (
    <form className="coupon" onSubmit={(event) => { event.preventDefault(); if (typed.trim()) setCode(typed.trim().toUpperCase()); setTyped(''); }}>
      <div><input value={typed} onChange={(event) => setTyped(event.target.value)} placeholder="Coupon code" aria-label="Coupon code" maxLength={30} autoComplete="off" /><button className="outline">Use</button></div>
      {problem && <small className="problem" role="alert">{problem}</small>}
    </form>
  );
}
