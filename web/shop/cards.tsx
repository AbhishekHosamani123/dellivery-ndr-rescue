/** Products as cards, alone or in rows, and the small parts of a card that other pages use too. */

import { useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { sizesOf } from '../../src/catalogue';
import { add, openView } from './Added';
import { soldOutLast, type Shown } from './find';
import { Icon, Photo } from './media';
import { reveal } from './motion';
import { kindName, percentOff, plural, rupees } from './names';
import { canAdd, inCart, toggleSaved, useShop } from './store';

export function Price({ product }: { product: Shown }) {
  const off = percentOff(product);
  return <p className="price"><b>{rupees(product.price)}</b>{off > 0 && <> <s aria-label={`Before ${rupees(product.was)}`}>{rupees(product.was)}</s> <em>{off}% off</em></>}</p>;
}

export function Stars({ product, onOpen }: { product: Shown; onOpen?: () => void }) {
  if (!product.reviews) return null;
  const inside = <><Icon name="star" /><b>{product.rating!.toFixed(1)}</b><small>({product.reviews})</small></>;
  const label = `${product.rating!.toFixed(1)} out of 5 stars, ${plural(product.reviews, 'review')}`;
  return onOpen ? <button className="stars" onClick={onOpen} aria-label={`${label}. Read them.`}>{inside}</button> : <span className="stars" role="img" aria-label={label}>{inside}</span>;
}

/** The heart. It bursts only when pressed, not when the page opens. */
export function Heart({ product }: { product: Shown }) {
  const { saved } = useShop();
  const [pressed, setPressed] = useState(false);
  const on = saved.includes(product.id);
  return (
    <button className={`save ${on ? 'on' : ''} ${on && pressed ? 'burst' : ''}`} aria-pressed={on} aria-label={`Save ${product.name}`}
      onClick={() => { setPressed(true); toggleSaved(product.id); }}>
      <span><Icon name="heart" /></span>
      {[0, 1, 2, 3, 4, 5, 6, 7].map((dot) => <i key={dot} style={{ '--turn': `${dot * 45}deg` } as CSSProperties} />)}
    </button>
  );
}

function AddButton({ product }: { product: Shown }) {
  useShop(); // The number in the cart decides whether one more can be added.
  const out = !canAdd(product);
  const full = !out && !canAdd(product, inCart(product.id) + 1);
  return (
    <button className="add" disabled={out || full} aria-haspopup={sizesOf(product).length ? 'dialog' : undefined} aria-label={out || full ? undefined : `Add ${product.name} to cart`} onClick={(event) => add(product.id, event.currentTarget)}>
      {out ? 'Sold out' : full ? 'All in your cart' : 'Add to cart'}
    </button>
  );
}

/** Only true numbers: it says nothing while there is enough. */
export function Stock({ product }: { product: Shown }) {
  if (product.stock === undefined || product.stock > 5) return null;
  return <span className="few">{product.stock ? `Only ${product.stock} left` : 'Sold out'}</span>;
}

export function Card({ product }: { product: Shown }) {
  return (
    <article className="card reveal" ref={reveal} data-item data-move={product.id}>
      <a className="picture" data-photo={product.id} href={`#/p/${product.id}`} tabIndex={-1} aria-hidden="true">
        <Photo product={product} sizes="(max-width: 640px) 46vw, 300px" />
        {product.photos > 1 && <Photo product={product} view={1} sizes="(max-width: 640px) 46vw, 300px" />}
        <Stock product={product} />
      </a>
      <Heart product={product} />
      <button className="peek" onClick={() => openView(product.id)} aria-label={`Quick view of ${product.name}`}><Icon name="eye" /> Quick view</button>
      <p className="kind"><span>{kindName(product.kind)}</span><Stars product={product} /></p>
      <a className="name" href={`#/p/${product.id}`}>{product.name}</a>
      <Price product={product} />
      <AddButton product={product} />
    </article>
  );
}

export function Grid({ products }: { products: Shown[] }) {
  return <div className="grid">{products.map((product) => <Card key={product.id} product={product} />)}</div>;
}

/** A row of products that scrolls sideways. It is not there when it has nothing to show. */
export function Shelf({ title, note, link, products }: { title: string; note?: ReactNode; link?: string; products: Shown[] }) {
  const row = useRef<HTMLDivElement>(null);
  if (!products.length) return null;
  const move = (direction: number) => row.current!.scrollBy({ left: direction * row.current!.clientWidth });
  return (
    <section className="shelf">
      <header>
        <div><h2>{title}</h2>{note && <p className="note">{note}</p>}</div>
        {link && <a className="plain" href={link}>See all</a>}
        {products.length > 5 && <span className="shelf-moves"><button className="round" onClick={() => move(-1)} aria-label={`${title}: go back`}><Icon name="left" /></button><button className="round" onClick={() => move(1)} aria-label={`${title}: show more`}><Icon name="right" /></button></span>}
      </header>
      <div className="shelf-row" ref={row}>{soldOutLast(products).map((product) => <Card key={product.id} product={product} />)}</div>
    </section>
  );
}

export function Crumbs({ children }: { children: ReactNode }) {
  return <nav className="crumbs" aria-label="You are here"><a href="#/">Home</a> <span aria-hidden="true">»</span> {children}</nav>;
}

export function Empty({ title, children }: { title: string; children: ReactNode }) {
  return <div className="empty"><h1>{title}</h1>{children}</div>;
}
