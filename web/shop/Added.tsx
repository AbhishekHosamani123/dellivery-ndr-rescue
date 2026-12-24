/** Adding to the cart: the photo flies to the cart icon and a short message appears. */

import { useEffect, useState } from 'react';
import { productById, type Product } from '../../src/catalogue';
import { Icon, Photo } from './media';
import { flyToCart } from './motion';
import { addToCart } from './store';

const SHOWN_MS = 3500;
let tell: ((product: Product) => void) | undefined;

/** `button` sits inside the element marked `data-item`, which also holds the photo. */
export function add(id: string, button: Element) {
  if (!addToCart(id)) return;
  flyToCart(button.closest('[data-item]')?.querySelector('img'));
  const product = productById(id);
  if (product) tell?.(product);
}

export function Added() {
  const [product, setProduct] = useState<Product>();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let timer = 0;
    tell = (added) => {
      setProduct(added);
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
      {product && <><Photo product={product} sizes="48px" /><p><b><Icon name="check" /> Added to cart</b>{product.name}</p><a href="#/checkout">View cart</a></>}
    </div>
  );
}
