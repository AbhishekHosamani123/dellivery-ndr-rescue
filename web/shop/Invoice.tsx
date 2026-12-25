import { useEffect, useState } from 'react';
import { lineKey, nameOf } from './cart';
import { Empty } from './cards';
import { Icon } from './media';
import { day, rupees } from './names';
import { refreshOrder, useShop, type MyOrder } from './store';
import { CostRows } from './Summary';

/** Made for paper. The print style in shop.css leaves out everything around it. */
export function Invoice({ id }: { id: string }) {
  const { orders } = useShop();
  const [found, setFound] = useState<MyOrder>();
  const [missing, setMissing] = useState(false);
  useEffect(() => { refreshOrder(id).then(setFound, () => setMissing(true)); }, [id]);
  const order = orders.find((one) => one.id === id) ?? found;
  if (!order) return missing ? <Empty title="We cannot find this order"><p>Please check the number in the address.</p><a className="solid" href="#/orders">Your orders</a></Empty> : <p className="wait" role="status">Loading the invoice…</p>;
  const { to } = order;
  return (
    <>
      <div className="invoice-buttons"><a className="plain" href={`#/order/${id}`}>Back to the order</a><button className="solid" onClick={() => print()}><Icon name="print" /> Print or save as PDF</button></div>
      <article className="invoice">
        <header>
          <p className="logo"><Icon name="spark" /> Shopi</p>
          <div><h1>Demo invoice</h1><p>Not a tax document. Nothing was sold.</p></div>
        </header>
        <dl>
          <div><dt>Order</dt><dd>{order.id}</dd></div>
          <div><dt>Date</dt><dd>{day(order.at)}</dd></div>
          <div><dt>Payment</dt><dd>{order.paid ? 'Paid online (test mode)' : 'Cash on delivery'}</dd></div>
          <div><dt>Address</dt><dd>{to ? <>{to.name}<br />{to.address}<br />{to.city} {to.pincode}</> : 'Shown only in the browser that ordered'}</dd></div>
        </dl>
        <table>
          <thead><tr><th scope="col">Product</th><th scope="col">Size</th><th scope="col">Pieces</th><th scope="col">Price</th><th scope="col">Amount</th></tr></thead>
          <tbody>
            {order.lines.map((line) => (
              <tr key={lineKey(line)}><th scope="row">{nameOf(line)}</th><td>{line.size ?? '–'}</td><td>{line.qty}</td><td>{rupees(line.price)}</td><td>{rupees(line.price * line.qty)}</td></tr>
            ))}
          </tbody>
        </table>
        <div className="totals"><CostRows cost={order} /></div>
      </article>
    </>
  );
}
