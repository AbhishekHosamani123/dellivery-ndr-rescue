import { useEffect, useState, type PointerEvent } from 'react';
import { cityOf } from '../../src/places';
import { RETURN_DAYS } from '../../src/returns';
import { add, say } from './Added';
import { BuyBox } from './Buy';
import { Crumbs, Heart, Price, Shelf, Stars, Stock } from './cards';
import { coloursOf, lookWith, type Shown } from './find';
import { Icon, Photo } from './media';
import { kindName, rupees } from './names';
import { arrivalText, isPincode, STORE_CITY } from './places';
import { ReviewList } from './Reviews';
import { loadPartners, onSale, openProduct, setPincode, useShop } from './store';
import { Window } from './Window';
import './product.css';

/** With a mouse the photo zooms in where the pointer is. A press opens it large, and a second press enlarges it more. */
function Gallery({ product }: { product: Shown }) {
  const [view, setView] = useState(0);
  const [large, setLarge] = useState(false);
  const [close, setClose] = useState(false);
  function follow(event: PointerEvent<HTMLElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty('--at', `${((event.clientX - box.left) / box.width) * 100}% ${((event.clientY - box.top) / box.height) * 100}%`);
  }
  const thumbs = product.photos > 1 && (
    <div className="thumbs">
      {Array.from({ length: product.photos }, (_, index) => (
        <button key={index} onClick={() => setView(index)} aria-pressed={index === view} aria-label={`Photo ${index + 1} of ${product.photos}`}><Photo product={product} view={index} sizes="76px" /></button>
      ))}
    </div>
  );
  return (
    <div className="gallery">
      <button className="gallery-main" onPointerMove={follow} onClick={() => setLarge(true)} aria-label={`Show the photo of ${product.name} large`}>
        <Photo key={view} product={product} view={view} eager alt={product.name} sizes="(max-width: 640px) 100vw, 560px" />
        <span className="round"><Icon name="search" /></span>
      </button>
      {thumbs}
      {large && (
        <Window title={product.name} className="large" onClose={() => { setLarge(false); setClose(false); }}>
          <button className={`large-photo ${close ? 'close' : ''}`} onClick={() => setClose(!close)} aria-label={close ? 'Show the whole photo' : 'Zoom in'}>
            <Photo key={view} product={product} view={view} eager alt={product.name} sizes="1000px" />
          </button>
          {thumbs}
        </Window>
      )}
    </div>
  );
}

/** Days are counted from the pincode alone, so we say that it is an estimate. */
function Arrival() {
  const { pincode } = useShop();
  const [typed, setTyped] = useState(pincode);
  const known = isPincode(typed);
  return (
    <div className="arrival">
      <Icon name="truck" />
      <label>Deliver to pincode<input value={typed} inputMode="numeric" autoComplete="postal-code" maxLength={6} placeholder="400013"
        onChange={(event) => { const next = event.target.value.replace(/\D/g, ''); setTyped(next); if (isPincode(next)) setPincode(next); }} /></label>
      <p role="status">
        {known ? <><b>Arrives {arrivalText(typed, Date.now())}</b>{cityOf(typed) && ` in ${cityOf(typed)}`}<small>An estimate from {STORE_CITY}, by distance. No delivery on Sundays.</small></>
          : typed.length === 6 ? 'This is not a pincode in India.' : <small>Type 6 digits to see when it can arrive.</small>}
      </p>
    </div>
  );
}

async function share(product: Shown) {
  const link = location.href.split('?')[0];
  try {
    if (navigator.share) return await navigator.share({ title: product.name, url: link });
    await navigator.clipboard.writeText(link);
    say('The link is copied');
  } catch (problem) { // Closing the share window is not a problem.
    if ((problem as Error).name !== 'AbortError') say('Copying did not work. Please copy the address of this page.');
  }
}

/** What others bought with it. While the shop cannot tell yet, one product for each other part of the outfit. */
function GoesWith({ product }: { product: Shown }) {
  const [bought, setBought] = useState<string[]>([]);
  useEffect(() => { loadPartners(product.id).then(({ ids }) => setBought(ids), () => {}); }, [product.id]);
  const products = onSale();
  const together = bought.flatMap((id) => products.find((one) => one.id === id && one.stock) ?? []).slice(0, 3);
  const list = together.length ? together : lookWith(product, products, 3);
  if (!list.length) return null;
  return (
    <section className="goes-with">
      <h2>Goes well with</h2>
      <p className="note">{together.length ? 'People often buy these together.' : 'Picked to complete the look.'}</p>
      {list.map((one) => (
        <div key={one.id} data-item>
          <a href={`#/p/${one.id}`}><Photo product={one} sizes="72px" /><span>{one.name}<b>{rupees(one.price)}</b></span></a>
          <button className="outline" onClick={(event) => add(one.id, event.currentTarget)} aria-label={`Add ${one.name} to cart`}>Add</button>
        </div>
      ))}
    </section>
  );
}

const FOR = { men: 'Men', women: 'Women', all: 'Everyone' };

export function ProductPage({ product, onAsk }: { product: Shown; onAsk: (question: string) => void }) {
  const { viewed } = useShop();
  useEffect(() => { openProduct(product.id); }, [product.id]);
  const products = onSale();
  const seen = viewed.filter((id) => id !== product.id).flatMap((id) => products.find((one) => one.id === id) ?? []);
  const near = (other: Shown) => (other.kind === product.kind ? 0 : 2) + (other.gender === product.gender ? 0 : 1);
  const similar = products.filter((other) => other.group === product.group && other.id !== product.id).sort((a, b) => near(a) - near(b)).slice(0, 10);
  const saved = product.was - product.price;
  const facts = [
    ['Colour', product.colour ?? coloursOf(product).join(', ')], ['Material', product.material], ['Made for', FOR[product.gender]], ['Good for', product.occasions?.join(', ')],
  ].filter(([, fact]) => fact);
  return (
    <>
      <Crumbs><a href={`#/c/${product.group}`}>{product.group}</a> <span aria-hidden="true">»</span> <a href={`#/c/${product.kind}`}>{kindName(product.kind)}</a> <span aria-hidden="true">»</span> <span aria-current="page">{product.name}</span></Crumbs>
      <section className="product" data-item>
        <Gallery product={product} />
        <div className="facts">
          <div className="facts-top"><h1>{product.name}</h1><Heart product={product} /></div>
          <Stars product={product} onOpen={() => { const reviews = document.getElementById('reviews')!; reviews.scrollIntoView({ block: 'start' }); reviews.focus({ preventScroll: true }); }} />
          <div className="facts-price"><Price product={product} />{saved > 0 && <small>You save {rupees(saved)}</small>}</div>
          <Stock product={product} />
          <p>{product.about}</p>
          <BuyBox product={product} />
          <Arrival />
          <ul className="promises">
            <li><Icon name="cash" /> Cash on delivery</li>
            <li><Icon name="back" /> Return within {RETURN_DAYS} days</li>
            <li><Icon name="chat" /> Missed delivery? Fix it in chat</li>
          </ul>
          <dl className="about">{facts.map(([name, fact]) => <div key={name}><dt>{name}</dt><dd>{fact}</dd></div>)}</dl>
          <div className="buttons">
            <button className="outline" onClick={() => onAsk(`Tell me about the ${product.name}`)}><Icon name="spark" /> Ask Shopi about this</button>
            <button className="outline" onClick={() => share(product)}><Icon name="share" /> Share</button>
          </div>
        </div>
      </section>
      <div className="product-more">
        <ReviewList product={product} />
        <GoesWith product={product} />
      </div>
      <Shelf title="You may also like" link={`#/c/${product.kind}`} products={similar} />
      <Shelf title="You looked at" products={seen} />
    </>
  );
}
