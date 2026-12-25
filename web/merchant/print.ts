/** Prints packing slips, or one picking list for many orders. */

import { productById } from '../../src/catalogue';
import { rupees, when, type Order } from './ui';

export function print(kind: 'slips' | 'pick', orders: Order[]) {
  const sheet = document.createElement('div');
  sheet.className = 'sheet';
  const add = (parent: Element, tag: string, text = '', className = '') => {
    const element = document.createElement(tag);
    element.textContent = text;
    if (className) element.className = className;
    return parent.appendChild(element);
  };
  const table = (parent: Element, head: string[], rows: string[][]) => {
    const box = add(parent, 'table');
    const first = add(box, 'tr');
    head.forEach((text) => add(first, 'th', text));
    rows.forEach((cells) => { const row = add(box, 'tr'); cells.forEach((text) => add(row, 'td', text)); });
  };
  if (kind === 'pick') {
    const pieces = new Map<string, number>();
    orders.forEach(({ lines }) => lines.forEach(({ id, qty }) => pieces.set(id, (pieces.get(id) ?? 0) + qty)));
    add(sheet, 'h1', 'Picking list');
    add(sheet, 'p', `${orders.length} orders, ${when(Date.now())}`);
    table(sheet, ['Pieces', 'Product', 'Orders'], [...pieces].sort((a, b) => b[1] - a[1]).map(([id, qty]) => [String(qty), productById(id)?.name ?? id, orders.filter(({ lines }) => lines.some((line) => line.id === id)).map((order) => order.id).join(', ')]));
  } else {
    for (const order of orders) {
      const slip = add(sheet, 'section');
      add(slip, 'h1', `Shopi, order ${order.id}`);
      add(slip, 'p', `For ${order.name}, ${order.city}. Ordered ${when(order.at)}.`);
      table(slip, ['Pieces', 'Product', 'Price'], order.lines.map(({ id, qty, price }) => [String(qty), productById(id)?.name ?? id, rupees(price * qty)]));
      add(slip, 'p', `To collect in cash: ${rupees(order.total)}`, 'total');
    }
  }
  document.body.append(sheet);
  addEventListener('afterprint', () => sheet.remove(), { once: true });
  window.print();
}
