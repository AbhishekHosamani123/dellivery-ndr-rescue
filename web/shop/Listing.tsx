/** A list of products with filters. The filters are part of the address, so going back shows the same list. */

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { sizesOf } from '../../src/catalogue';
import { Crumbs, Grid, Shelf } from './cards';
import { bestSellers, chipsOf, coloursOf, countWith, filtered, fromQuery, NO_FILTER, priceName, SORTS, swatch, toQuery, type Filter, type Shown, type Sort } from './find';
import { Icon } from './media';
import { rearrange } from './motion';
import { KINDS, plural } from './names';
import { setQuery } from './route';
import { onSale } from './store';
import { Window } from './Window';
import './listing.css';

const PRICES = [[0, 499], [500, 999], [1000, 1999], [2000, 0]];
const SIZE_NAMES: [string, string[]][] = [['Clothing size', ['shirt', 't-shirt', 'jacket', 'dress']], ['Waist in inches', ['jeans']], ['Shoe size (UK)', ['sneaker', 'formal-shoe']]];

type Change = (part: Partial<Filter>) => void;

function Choice({ on, count, onPress, children }: { on: boolean; count: number; onPress: () => void; children: ReactNode }) {
  return <button type="button" className="choice" aria-pressed={on} disabled={!count && !on} onClick={onPress}><Icon name="check" /><span>{children}</span><small>{count}</small></button>;
}

function Part({ title, children, open = true }: { title: string; children: ReactNode; open?: boolean }) {
  return <details open={open}><summary>{title}</summary><div>{children}</div></details>;
}

/** Only what can make a difference in this list is offered. Each choice says how many products it would leave. */
function Filters({ products, filter, change }: { products: Shown[]; filter: Filter; change: Change }) {
  const count = (part: Partial<Filter>) => countWith(products, filter, part);
  const toggle = (key: 'kinds' | 'sizes' | 'colours', value: string) => change({ [key]: filter[key].includes(value) ? filter[key].filter((one) => one !== value) : [...filter[key], value] });
  const kinds = KINDS.filter(({ kind }) => products.some((product) => product.kind === kind));
  const colours = [...new Set(products.flatMap(coloursOf))];
  const mixed = products.some(({ gender }) => gender === 'men') && products.some(({ gender }) => gender === 'women');
  const sizes = SIZE_NAMES.map(([name, of]) => [name, sizesOf(products.find(({ kind }) => of.includes(kind)) ?? { kind: 'bag' })] as const).filter(([, list]) => list.length);
  const price = (event: { currentTarget: HTMLInputElement }) => change({ [event.currentTarget.name]: Math.max(0, Number(event.currentTarget.value) || 0) });
  return (
    <div className="filters">
      {mixed && (
        <Part title="For">
          {[['men', 'Men'], ['women', 'Women']].map(([gender, label]) => <Choice key={gender} on={filter.gender === gender} count={count({ gender })} onPress={() => change({ gender: filter.gender === gender ? '' : gender })}>{label}</Choice>)}
        </Part>
      )}
      {kinds.length > 1 && <Part title="Kind">{kinds.map(({ kind, label }) => <Choice key={kind} on={filter.kinds.includes(kind)} count={count({ kinds: [kind] })} onPress={() => toggle('kinds', kind)}>{label}</Choice>)}</Part>}
      <Part title="Price">
        {PRICES.map(([min, max]) => {
          const on = filter.min === min && filter.max === max;
          return <Choice key={min} on={on} count={count({ min, max })} onPress={() => change(on ? { min: 0, max: 0 } : { min, max })}>{priceName(min, max)}</Choice>;
        })}
        <div className="price-boxes" key={`${filter.min} ${filter.max}`}>
          {[['min', 'From ₹', filter.min], ['max', 'To ₹', filter.max]].map(([name, label, value]) => (
            <label key={name}>{label}<input name={String(name)} inputMode="numeric" maxLength={6} defaultValue={value || ''} onBlur={price} onKeyDown={(event) => { if (event.key === 'Enter') price(event); }} /></label>
          ))}
        </div>
      </Part>
      {sizes.map(([name, list]) => (
        <Part key={name} title={name} open={sizes.length === 1}>
          <div className="squares">{list.map((size) => <button type="button" key={size} aria-pressed={filter.sizes.includes(size)} onClick={() => toggle('sizes', size)}>{size}</button>)}</div>
        </Part>
      ))}
      {colours.length > 1 && (
        <Part title="Colour">
          <div className="colours">
            {colours.map((colour) => (
              <button type="button" key={colour} aria-pressed={filter.colours.includes(colour)} disabled={!count({ colours: [colour] }) && !filter.colours.includes(colour)} onClick={() => toggle('colours', colour)}>
                <i style={{ background: swatch(colour) }} />{colour}
              </button>
            ))}
          </div>
        </Part>
      )}
      {products.some(({ rating }) => rating) && (
        <Part title="Stars">
          {[4, 3].map((stars) => <Choice key={stars} on={filter.stars === stars} count={count({ stars })} onPress={() => change({ stars: filter.stars === stars ? 0 : stars })}><span className="gold">{'★'.repeat(stars)}</span> and more</Choice>)}
        </Part>
      )}
      <Part title="Offers and stock">
        {[1, 40, 50].map((off) => <Choice key={off} on={filter.off === off} count={count({ off })} onPress={() => change({ off: filter.off === off ? 0 : off })}>{off > 1 ? `${off}% off or more` : 'On sale'}</Choice>)}
        <Choice on={filter.stock} count={count({ stock: true })} onPress={() => change({ stock: !filter.stock })}>In stock</Choice>
      </Part>
    </div>
  );
}

/** `children` says what to do when the list was empty from the start. */
export function Listing({ title, products, query, children }: { title: string; products: Shown[]; query: string; children?: ReactNode }) {
  const [filter, setFilter] = useState(() => fromQuery(query));
  const [sheet, setSheet] = useState(false);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else setQuery(toQuery(filter));
  }, [filter]);
  const change: Change = (part) => rearrange(() => setFilter({ ...filter, ...part }));
  const clear = () => change({ ...NO_FILTER, sort: filter.sort });
  const shown = filtered(products, filter);
  const chips = chipsOf(filter);
  if (!products.length) return <><Crumbs>{title}</Crumbs><div className="empty">{children}</div><Shelf title="Best sellers" products={bestSellers(onSale())} /></>;
  const filters = <Filters products={products} filter={filter} change={change} />;
  return (
    <>
      <Crumbs>{title}</Crumbs>
      <div className="columns">
        <aside>{filters}</aside>
        <section>
          <div className="list-title">
            <h1>{title}</h1>
            <span role="status">{plural(shown.length, 'product')}</span>
            <button className="outline filter-open" onClick={() => setSheet(true)}><Icon name="filter" /> Filter{chips.length > 0 && ` (${chips.length})`}</button>
            <select aria-label="Sort by" value={filter.sort} onChange={(event) => change({ sort: event.target.value as Sort })}>
              {Object.entries(SORTS).map(([value, [label]]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          {chips.length > 0 && (
            <ul className="chosen" aria-label="Filters in use">
              {chips.map(({ label, without }) => <li key={label}><button onClick={() => change(without)} aria-label={`Remove the filter ${label}`}>{label}<Icon name="close" /></button></li>)}
              <li><button className="plain" onClick={clear}>Clear all</button></li>
            </ul>
          )}
          {shown.length ? <Grid products={shown} />
            : <div className="empty"><h2>No product has all of these</h2><p>Take out a filter above, or start again.</p><button className="solid" onClick={clear}>Clear all filters</button></div>}
        </section>
      </div>
      {sheet && (
        <Window title="Filter" className="sheet" onClose={() => setSheet(false)}>
          {filters}
          <footer><button className="outline" onClick={clear}>Clear all</button><button className="solid" onClick={(event) => event.currentTarget.closest('dialog')!.close()}>Show {plural(shown.length, 'product')}</button></footer>
        </Window>
      )}
    </>
  );
}
