/** The top of every page: the logo, the search with its suggestions, and the menu. */

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { allPieces } from './cart';
import { find, suggest, suggestKinds, type Shown } from './find';
import { Icon, Photo } from './media';
import { useSlider } from './motion';
import { FREE_FROM, KINDS, NAV, REPO, rupees } from './names';
import type { Route } from './route';
import { forgetSearches, keepSearch, noteSearch, onSale, useShop } from './store';

/** The shop counts a search when someone has stopped typing for this long. */
const STOPPED_MS = 1500;

interface Option { href: string; label: string; product?: Shown }
const searchLink = (words: string) => `#/search/${encodeURIComponent(words)}`;

function options(typed: string, searches: string[]): [string, Option[]][] {
  const kinds = (list: typeof KINDS) => list.map(({ kind, label }) => ({ href: `#/c/${kind}`, label }));
  if (!typed) return [['Your last searches', searches.map((words) => ({ href: searchLink(words), label: words }))], ['Popular', kinds(KINDS.slice(0, 6))]];
  const found = find(typed, onSale());
  const products = [...suggest(typed, onSale()), ...found].filter((product, index, all) => all.indexOf(product) === index);
  return [
    ['Kinds', kinds(suggestKinds(typed).slice(0, 3))],
    ['Products', products.slice(0, 5).map((product) => ({ href: `#/p/${product.id}`, label: product.name, product }))],
    ['Search', [{ href: searchLink(typed), label: found.length ? `See all ${found.length} results for “${typed}”` : `Search for “${typed}”` }]],
  ];
}

function Search({ route }: { route: Route }) {
  const { searches } = useShop();
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const typed = text.trim();
  const groups = open ? options(typed, searches).filter(([, list]) => list.length) : [];
  const all = groups.flatMap(([, list]) => list);

  useEffect(() => { setText(route.page === 'search' ? route.argument : ''); }, [route]);
  useEffect(() => {
    if (!open || typed.length < 3) return;
    const timer = setTimeout(() => noteSearch(typed), STOPPED_MS);
    return () => clearTimeout(timer);
  }, [open, typed]);

  function chosen() {
    if (typed) {
      noteSearch(typed);
      keepSearch(typed);
    }
    setOpen(false);
    setAt(-1);
    input.current!.blur();
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (at < 0 && !typed) return;
    location.hash = at < 0 ? searchLink(typed) : all[at].href;
    chosen();
  }
  function press(event: KeyboardEvent) {
    if (event.key === 'Escape') setOpen(false);
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    setOpen(true);
    const places = all.length + 1; // One of them is the text box itself.
    setAt(((at + 1 + (event.key === 'ArrowDown' ? 1 : places - 1)) % places) - 1);
  }
  return (
    <form className="search" role="search" onSubmit={submit} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
      <input ref={input} type="search" enterKeyHint="search" autoComplete="off" maxLength={60} placeholder="Search for shirts, shoes, bags…" aria-label="Search products" value={text}
        role="combobox" aria-autocomplete="list" aria-expanded={all.length > 0} aria-controls="suggestions" aria-activedescendant={at < 0 ? undefined : `suggestion-${at}`}
        onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onKeyDown={press} onChange={(event) => { setText(event.target.value); setOpen(true); setAt(-1); }} />
      <button aria-label="Search"><Icon name="search" /></button>
      {all.length > 0 && (
        <div className="suggestions" onMouseDown={(event) => event.preventDefault()}>
          <div id="suggestions" role="listbox" aria-label="Suggestions">
            {groups.map(([title, list]) => (
              <div key={title} role="group" aria-label={title}>
                <p aria-hidden="true">{title}</p>
                {list.map((option) => {
                  const place = all.indexOf(option);
                  return (
                    <a key={option.href} id={`suggestion-${place}`} role="option" aria-selected={place === at} tabIndex={-1} href={option.href} onClick={chosen}>
                      {option.product ? <Photo product={option.product} sizes="44px" /> : <Icon name={title === 'Your last searches' ? 'clock' : title === 'Search' ? 'search' : 'right'} />}
                      <span>{option.label}</span>{option.product && <b>{rupees(option.product.price)}</b>}
                    </a>
                  );
                })}
              </div>
            ))}
          </div>
          {!typed && searches.length > 0 && <button type="button" className="plain" onClick={forgetSearches}>Forget my searches</button>}
        </div>
      )}
    </form>
  );
}

export function Header({ route }: { route: Route }) {
  const { cart, saved } = useShop();
  const place = route.page === 'c' ? route.argument : route.page;
  const menu = useSlider<HTMLElement>(place);
  const pieces = allPieces(cart);
  return (
    <header className="shop-header">
      <div className="strip">
        <div><a href="#/demo"><b>Watch the demo</b></a><a href={REPO}>Source code</a></div>
        <span>Free delivery on orders from {rupees(FREE_FROM)}</span>
        <a href="/console">Merchant dashboard</a>
      </div>
      <div className="brandbar">
        <a className="logo" href="#/"><Icon name="spark" /> Shopi</a>
        <Search route={route} />
        <div className="shortcuts">
          <a href="#/account" aria-label="Your details and orders"><Icon name="user" /></a>
          <a href="#/saved" aria-label={`Saved products, ${saved.length}`}><Icon name="heart" />{saved.length > 0 && <b key={saved.length}>{saved.length}</b>}</a>
          <a data-cart href="#/cart" aria-label={`Cart, ${pieces} items`}><Icon name="bag" />{pieces > 0 && <b key={pieces}>{pieces}</b>}</a>
        </div>
      </div>
      <nav className="menu" aria-label="Categories" ref={menu}>
        {NAV.map(([label, path]) => <a key={label} href={path ? `#/c/${path}` : '#/'} aria-current={place === path ? 'page' : undefined}>{label}</a>)}
        <a href="#/orders" aria-current={place === 'orders' ? 'page' : undefined}>Orders</a>
      </nav>
    </header>
  );
}
