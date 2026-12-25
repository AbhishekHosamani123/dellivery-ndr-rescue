/** Adding to the cart: the photo flies to the cart icon and a short message appears. Other short messages use the same place. */

import { useEffect, useState } from 'react';
import { productById, sizesOf, type Product } from '../../src/catalogue';
import { Icon, Photo } from './media';
import { flyToCart } from './motion';
import { addToCart } from './store';

const SHOWN_MS = 3500;
interface Message { text: string; product?: Product }
let tell: ((message: Message) => void) | undefined;
let look: ((id: string) => void) | undefined;

export const say = (text: string) => tell?.({ text });
/** Shows a product in a window. QuickView.tsx listens. */
export const openView = (id: string) => look?.(id);
export function onView(listener: (id: string) => void) {
  look = listener;
  return () => { look = undefined; };
}

/** `button` sits inside the element marked `data-item`, which also holds the photo. A product with sizes opens in a window first, to choose one. */
export function add(id: string, button: Element, size?: string) {
  const product = productById(id)!;
  if (!size && sizesOf(product).length) return openView(id);
  if (!addToCart(id, size)) return;
  flyToCart(button.closest('[data-item]')?.querySelector('img'));
  tell?.({ product, text: size ? `${product.name}, size ${size}` : product.name });
}

export function Added() {
  const [message, setMessage] = useState<Message>();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let timer = 0;
    tell = (next) => {
      setMessage(next);
      setOpen(true);
      clearTimeout(timer);
      timer = window.setTimeout(() => setOpen(false), SHOWN_MS);
    };
    return () => {
      tell = undefined;
      clearTimeout(timer);
    };
  }, []);
  return (
    <div className={`toast ${open ? 'is-open' : ''}`} role="status" inert={!open}>
      {message?.product && <><Photo key={message.product.id} product={message.product} sizes="48px" /><p><b><Icon name="check" /> Added to cart</b>{message.text}</p><a href="#/cart">View cart</a></>}
      {message && !message.product && <p className="toast-text"><Icon name="check" /> {message.text}</p>}
    </div>
  );
}
