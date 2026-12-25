import { useState } from 'react';
import { priceCart, productById } from '../../src/catalogue';
import { Bar } from './Bar';
import { allPieces, needsSize } from './cart';
import { Empty, Shelf } from './cards';
import { bestSellers, picksFor } from './find';
import { plural, rupees } from './names';
import { go } from './route';
import { checkoutPath, onSale, useShop } from './store';
import { CartLines, CouponBox, FreeDelivery, Steps, Totals, useCoupon } from './Summary';

export function Cart() {
  const { cart, viewed } = useShop();
  const coupon = useCoupon();
  const [asked, setAsked] = useState(false);
  const products = onSale();
  if (!cart.length) {
    const picks = picksFor(viewed, products, 10);
    return (
      <>
        <Empty title="Your cart is empty"><p>Add something you like, then come back here to order it.</p><a className="solid" href="#/c/all">See all products</a></Empty>
        <Shelf title={picks.length ? 'Picked for you' : 'Best sellers'} products={picks.length ? picks : bestSellers(products)} />
      </>
    );
  }
  const cost = { ...priceCart(cart, products, () => coupon.coupon?.discount ?? 0), coupon: coupon.coupon?.code };
  const saved = cart.reduce((sum, { id, qty }) => sum + (productById(id)!.was - productById(id)!.price) * qty, cost.discount);
  function checkout() {
    if (!cart.some(needsSize)) return go(checkoutPath());
    setAsked(true);
    document.querySelector<HTMLElement>('.line-size option[disabled]')!.closest('select')!.focus();
  }
  return (
    <>
      <Steps at={0} />
      <div className="checkout">
        <section className="panel">
          <h1>Your cart <small>{plural(allPieces(cart), 'piece')}</small></h1>
          <FreeDelivery subtotal={cost.subtotal} />
          <CartLines asked={asked} />
        </section>
        <Totals cost={cost}>
          {saved > 0 && <p className="saving"><span>You save</span><span>{rupees(saved)}</span></p>}
          <CouponBox {...coupon} />
          <Bar label="Total" price={cost.total}><button className="solid" onClick={checkout}>Go to checkout</button></Bar>
          <a className="plain" href="#/c/all">Look for more</a>
        </Totals>
      </div>
      <Shelf title="You may also like" products={picksFor(cart.map(({ id }) => id), products, 10)} />
    </>
  );
}
