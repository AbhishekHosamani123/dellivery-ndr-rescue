/** Choosing a size and buying. The product page and the quick view use the same parts. */

import { useRef, useState, type ReactNode } from 'react';
import { sizesOf } from '../../src/catalogue';
import { add } from './Added';
import { Bar } from './Bar';
import type { Shown } from './find';
import { fitOf, sizeFor } from './fit';
import { Icon } from './media';
import { go } from './route';
import { addToCart, canAdd, checkoutPath, inCart, useShop } from './store';
import { Window } from './Window';

function SizeGuide({ product, onChoose, onClose }: { product: Shown; onChoose: (size: string) => void; onClose: () => void }) {
  const [typed, setTyped] = useState('');
  const fit = fitOf(product);
  const measure = Number(typed);
  const best = measure > 0 ? sizeFor(fit, measure) : undefined;
  return (
    <Window title="Size guide" className="guide" onClose={onClose}>
      <p>{fit.how} Then type the number here.</p>
      <label className="field">Your {fit.measure.toLowerCase()} in {fit.unit}<input inputMode="decimal" value={typed} maxLength={5} onChange={(event) => setTyped(event.target.value.replace(',', '.').replace(/[^\d.]/g, ''))} /></label>
      <p className="guide-answer" role="status">
        {best ? <>Size <b>{best}</b> should fit you. <button className="plain" onClick={() => { onChoose(best); onClose(); }}>Choose {best}</button></> : measure > 0 && typed.length > 1 ? 'We have no size for this measure. Please check the number.' : ' '}
      </p>
      <table>
        <thead><tr><th scope="col">Size</th><th scope="col">{fit.measure} up to</th></tr></thead>
        <tbody>
          {fit.rows.map(({ size, upTo }) => <tr key={size} className={size === best ? 'best' : ''}><th scope="row">{size}</th><td>{upTo} {fit.unit}{fit.unit === 'inches' && <small> ({Math.round(upTo * 2.54)} cm)</small>}</td></tr>)}
        </tbody>
      </table>
      <p className="note">A guide only. Every cut is a little different, and you can send it back if it does not fit.</p>
    </Window>
  );
}

/** Sizes as buttons. Products without sizes show nothing. */
function SizeChoice({ product, size, asked, onChoose }: { product: Shown; size: string; asked: number; onChoose: (size: string) => void }) {
  const [guide, setGuide] = useState(false);
  const sizes = sizesOf(product);
  if (!sizes.length) return null;
  return (
    <div className="sizes" role="radiogroup" aria-label="Size">
      <p><span>Size{size && <>: <b>{size}</b></>}</span><button type="button" className="plain guide-open" onClick={() => setGuide(true)}><Icon name="ruler" /> Size guide</button></p>
      <div className={`size-list ${asked ? 'asked' : ''}`} key={asked}>
        {sizes.map((one) => <label key={one}><input type="radio" name={`size-${product.id}`} value={one} checked={size === one} onChange={() => onChoose(one)} /><span>{one}</span></label>)}
      </div>
      {asked > 0 && <p className="problem" role="alert">Please choose a size first.</p>}
      {guide && <SizeGuide product={product} onChoose={onChoose} onClose={() => setGuide(false)} />}
    </div>
  );
}

/** `more` is a link that follows the buttons in a window. On the page itself they are the bar at the bottom of a phone. */
export function BuyBox({ product, onAdded, more }: { product: Shown; onAdded?: () => void; more?: ReactNode }) {
  useShop(); // The number in the cart decides whether one more can be added.
  const [size, setSize] = useState('');
  const [asked, setAsked] = useState(0); // Counts, so that the row shakes again on the second try.
  const box = useRef<HTMLDivElement>(null);
  const out = !canAdd(product);
  const full = !out && !canAdd(product, inCart(product.id) + 1);

  /** Runs with the chosen size, or asks for one first. */
  function withSize(then: () => void) {
    if (!sizesOf(product).length || size) return then();
    setAsked(asked + 1);
    box.current!.querySelector<HTMLInputElement>('.sizes input')!.focus();
  }
  const buttons = (
    <>
      <button className="outline" disabled={out || full} onClick={(event) => { const button = event.currentTarget; withSize(() => { add(product.id, button, size); onAdded?.(); }); }}>
        {out ? 'Sold out' : full ? 'All in your cart' : 'Add to cart'}
      </button>
      <button className="solid" disabled={out} onClick={() => withSize(() => { if (!inCart(product.id, size)) addToCart(product.id, size); go(checkoutPath()); })}>Buy now</button>
    </>
  );
  return (
    <div className="buy" ref={box}>
      <SizeChoice product={product} size={size} asked={size ? 0 : asked} onChoose={setSize} />
      {more ? <div className="buttons">{buttons}{more}</div> : <Bar label="Price" price={product.price}>{buttons}</Bar>}
    </div>
  );
}
