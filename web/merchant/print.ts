/** Prints packing slips, or one picking list for many orders. */

import { rupees, when } from './format';
import { addressLines, nameOf, payText, pickList, sizeText, sums, type Order } from './order';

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
    const picks = pickList(orders);
    add(sheet, 'h1', 'Picking list');
    add(sheet, 'p', `${orders.length} orders, ${picks.reduce((sum, { qty }) => sum + qty, 0)} pieces, ${when(Date.now())}`);
    table(sheet, ['Pieces', 'Product', 'Size', 'Orders'], picks.map(({ qty, name, size, orders: ids }) => [String(qty), name, size, ids.join(', ')]));
  } else {
    for (const order of orders) {
      const slip = add(sheet, 'section');
      add(slip, 'h1', `Shopi, order ${order.id}`);
      add(slip, 'p', `Ordered ${when(order.at)}.${order.sample ? ' This is a made-up sample order. Do not send it.' : ''}`);
      const address = add(slip, 'address');
      add(address, 'small', 'Deliver to');
      addressLines(order).forEach((line) => add(address, 'div', line));
      table(slip, ['Pieces', 'Product', 'Size', 'Price'], order.lines.map((line) => [String(line.qty), nameOf(line.id), sizeText(order, line), rupees(line.price * line.qty)]));
      const list = add(slip, 'dl');
      sums(order).forEach(([label, amount]) => { add(list, 'dt', label); add(list, 'dd', amount); });
      add(slip, 'p', payText(order), 'total');
    }
  }
  document.body.append(sheet);
  addEventListener('afterprint', () => sheet.remove(), { once: true });
  window.print();
}
