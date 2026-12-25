/** The demo shop: browse, order cash on delivery, then see a failed delivery being rescued. */

import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type PointerEvent, type ReactNode } from 'react';
import { MAX_QTY, priceCart, productById, searchProducts, type CartLine, type Kind, type Product } from '../../src/catalogue';
import SplitFlapText from '../react-bits/SplitFlapText';
import { add, Added } from './Added';
import { Assistant } from './Assistant';
import { Icon, Photo } from './media';
import { rearrange, reveal, turnPage, useSlider } from './motion';
import type { ShopOrder } from '../../src/orders';
import { addToCart, canAdd, failOrder, inCart, loadOffer, loadPrices, loadReviews, onSale, placeOrder, reachCheckout, refreshOrder, sendReview, setCode, setQty, toggleSaved, tryCode, useShop, visit, type Offer, type Reviews } from './store';

const REPO = 'https://github.com/AbhishekHosamani123/dellivery-ndr-rescue';

const NAV = [['Home', ''], ["Men's", 'men'], ["Women's", 'women'], ['Clothing', 'clothing'], ['Footwear', 'footwear'], ['Accessories', 'accessories']];

const KINDS: [Kind, string, string][] = [
  ['shirt', 'Shirts', 'clothing'], ['t-shirt', 'T-Shirts', 'clothing'], ['jeans', 'Denim', 'clothing'], ['jacket', 'Jackets', 'clothing'],
  ['dress', 'Dresses', 'clothing'], ['sneaker', 'Sneakers', 'footwear'], ['formal-shoe', 'Loafers & Boots', 'footwear'],
  ['bag', 'Bags', 'accessories'], ['watch', 'Watches', 'accessories'],
];

const SLIDES = [
  { badge: 'Everyday style', title: "Men's & Women's Fashion", link: 'clothing', button: 'Shop now', photo: 'fashion', look: 'red' },
  { badge: 'New season', title: 'Trending Footwear & Sneakers', link: 'footwear', button: 'Explore now', photo: 'shoes', look: 'blue' },
  { badge: 'Just in', title: 'Dresses for Every Plan', link: 'dress', button: 'View collection', photo: 'rack', look: 'grey' },
];

/** The photo that stands for each category. */
const COVERS: Record<Kind, string> = {
  shirt: 'linen-shirt', 't-shirt': 'stripe-tee', jeans: 'slim-jeans', jacket: 'denim-jacket', dress: 'floral-dress',
  sneaker: 'chunky-shoe', 'formal-shoe': 'loafers', bag: 'tan-bag', watch: 'bamboo-watch',
};

const PROMOS = [
  { title: 'Bags that go with everything', link: 'bag', product: 'red-bag' },
  { title: 'Jackets for the cold months', link: 'jacket', product: 'wind-jacket' },
];

const FEATURED = ['linen-shirt', 'chunky-shoe', 'floral-dress', 'backpack', 'denim-jacket', 'bamboo-watch', 'stripe-tee', 'navy-shoe', 'green-dress', 'tan-bag', 'wind-jacket', 'loafers'];
const GROUPS = [['', 'Featured'], ['clothing', 'Clothing'], ['footwear', 'Footwear'], ['accessories', 'Accessories']];

const SORTS: Record<string, [string, (a: Product, b: Product) => number]> = {
  picks: ['Our picks', () => 0],
  low: ['Price: low to high', (a, b) => a.price - b.price],
  high: ['Price: high to low', (a, b) => b.price - a.price],
  off: ['Biggest discount', (a, b) => percentOff(b) - percentOff(a)],
};

const REASONS = [
  ['CUSTOMER_NOT_REACHABLE', 'I was not at home'],
  ['ADDRESS_ISSUE', 'The address was wrong or incomplete'],
  ['COD_NOT_READY', 'I did not have cash'],
  ['CUSTOMER_REFUSED', 'I refused it'],
  ['FUTURE_DELIVERY_REQUESTED', 'I asked for a later day'],
];
const LANGUAGES = [['en', 'English'], ['hinglish', 'Hinglish'], ['hi', 'हिन्दी'], ['ta', 'தமிழ்']];

const PROBLEMS = ['NOT AT HOME', 'WRONG ADDRESS', 'NO CASH READY'];
const FIXES = ['FRI EVENING', 'ADDRESS FIXED', 'PAY LINK SENT'];

const rupees = (amount: number) => `₹${amount.toLocaleString('en-IN')}`;
const go = (path: string) => { location.hash = `/${path}`; };
const percentOff = ({ price, was }: Product) => Math.round((1 - price / was) * 100);
const belongs = (product: Product, place: string) =>
  product.kind === place || product.group === place || product.gender === place || (product.gender === 'all' && /^(wo)?men$/.test(place));
const cheapest = (place: string) => Math.min(...onSale().filter((product) => belongs(product, place)).map((product) => product.price));
const count = (lines: CartLine[]) => lines.reduce((sum, line) => sum + line.qty, 0);

/** The page in the address bar. A product's photo moves between its card and its page. */
function useRoute(): string[] {
  const read = () => location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  const [route, setRoute] = useState(read);
  const shown = useRef(route);
  useEffect(() => {
    history.scrollRestoration = 'manual';
    const heights = new Map<number, number>();
    let entry = 0;
    let latest = 0;
    const enter = () => { // Going back returns to where you were. New pages start at the top.
      const known = (history.state as { entry?: number } | null)?.entry;
      entry = known ?? ++latest;
      latest = Math.max(latest, entry);
      if (known === undefined) history.replaceState({ entry }, '');
      return heights.get(entry) ?? 0;
    };
    enter();
    const scrolled = () => heights.set(entry, scrollY);
    const cardPhoto = (id: string) => document.querySelector<HTMLElement>(`.card [data-photo="${CSS.escape(id)}"]`);
    const change = () => {
      const [oldPage, oldId] = shown.current;
      const next = read();
      shown.current = next;
      heights.set(entry, scrollY);
      const height = enter();
      turnPage(() => setRoute(next), () => {
        const card = next[0] === 'p' ? cardPhoto(next[1]) : null;
        if (!card) return;
        document.querySelector<HTMLElement>('.gallery-main')?.style.setProperty('view-transition-name', 'none');
        card.style.setProperty('view-transition-name', 'photo');
      }, () => {
        scrollTo(0, height);
        if (oldPage !== 'p' || next[0] === 'p') return;
        const card = cardPhoto(oldId);
        card?.style.setProperty('view-transition-name', 'photo');
        setTimeout(() => card?.style.removeProperty('view-transition-name'), 600);
      });
    };
    addEventListener('hashchange', change);
    addEventListener('scroll', scrolled, { passive: true });
    return () => {
      removeEventListener('hashchange', change);
      removeEventListener('scroll', scrolled);
    };
  }, []);
  return route;
}

function Header({ page }: { page: string }) {
  const { cart, saved } = useShop();
  const menu = useSlider<HTMLElement>(page);
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = String(new FormData(event.currentTarget).get('q')).trim();
    if (text) go(`search/${encodeURIComponent(text)}`);
  }
  return (
    <header className="shop-header">
      <div className="strip">
        <a href={REPO}>Source code</a>
        <span>Free shipping on orders from ₹999</span>
        <a href="/console">Merchant dashboard</a>
      </div>
      <div className="brandbar">
        <a className="logo" href="#/"><Icon name="spark" /> Shopi</a>
        <form className="search" onSubmit={search} role="search">
          <input name="q" placeholder="Enter your product name…" aria-label="Search products" />
          <button aria-label="Search"><Icon name="search" /></button>
        </form>
        <div className="shortcuts">
          <a href="#/orders" aria-label="Your orders"><Icon name="user" /></a>
          <a href="#/saved" aria-label={`Saved products, ${saved.length}`}><Icon name="heart" />{saved.length > 0 && <b key={saved.length}>{saved.length}</b>}</a>
          <a data-cart href="#/checkout" aria-label={`Cart, ${count(cart)} items`}><Icon name="bag" />{cart.length > 0 && <b key={count(cart)}>{count(cart)}</b>}</a>
        </div>
      </div>
      <nav className="menu" aria-label="Categories" ref={menu}>
        {NAV.map(([label, path]) => <a key={label} href={path ? `#/c/${path}` : '#/'} aria-current={page === path ? 'page' : undefined}>{label}</a>)}
        <a href="#/orders" aria-current={page === 'orders' ? 'page' : undefined}>Orders</a>
      </nav>
    </header>
  );
}

function Hero() {
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(true); // The running dot in shop.css times the slides, and stops while the pointer is here.
  const next = (index: number) => setAt((index + SLIDES.length) % SLIDES.length);
  const show = (index: number) => {
    setPlaying(false);
    next(index);
  };
  const slide = SLIDES[at];
  return (
    <section className={`hero-slide ${slide.look}`} aria-label="Featured">
      {SLIDES.map((one, index) => (
        <img key={one.photo} className={index === at ? 'on' : ''} src={`/photos/hero-${one.photo}.webp`} alt="" width="1600" height="696" fetchPriority={index ? 'low' : 'high'} />
      ))}
      <div className="hero-text" key={at}>
        <span className="badge">{slide.badge}</span>
        <h1>{slide.title}</h1>
        <p>Starting at <b>{rupees(cheapest(slide.link))}</b></p>
        <a className="pill" href={`#/c/${slide.link}`}>{slide.button} →</a>
      </div>
      <button className="arrow before" onClick={() => show(at - 1)} aria-label="Previous slide"><Icon name="left" /></button>
      <button className="arrow after" onClick={() => show(at + 1)} aria-label="Next slide"><Icon name="right" /></button>
      <div className={`dots ${playing ? 'playing' : ''}`}>
        {SLIDES.map((one, index) => (
          <button key={one.title} onClick={() => show(index)} aria-label={`Slide ${index + 1}`} aria-current={index === at}><i onAnimationEnd={() => next(at + 1)} /></button>
        ))}
      </div>
    </section>
  );
}

function Price({ product }: { product: Product }) {
  return <p className="price"><b>{rupees(product.price)}</b> <s>{rupees(product.was)}</s> <em>{percentOff(product)}% off</em></p>;
}

/** The heart. It bursts only when pressed, not when the page opens. */
function Heart({ product }: { product: Product }) {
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

function AddButton({ product, className }: { product: Product; className: string }) {
  const out = !canAdd(product);
  const full = !out && !canAdd(product, inCart(product.id) + 1);
  return (
    <button className={className} disabled={out || full} onClick={(event) => add(product.id, event.currentTarget)}>
      {out ? 'Sold out' : full ? 'All in your cart' : 'Add to cart'}
    </button>
  );
}

function Stock({ product }: { product: Product }) {
  if (product.stock === undefined || product.stock > 5) return null;
  return <span className="few">{product.stock ? `Only ${product.stock} left` : 'Sold out'}</span>;
}

function Card({ product }: { product: Product }) {
  return (
    <article className="card reveal" ref={reveal} data-item data-move={product.id}>
      <a className="picture" data-photo={product.id} href={`#/p/${product.id}`} tabIndex={-1} aria-hidden="true">
        <Photo product={product} sizes="(max-width: 640px) 46vw, 300px" />
        {product.photos > 1 && <Photo product={product} view={1} sizes="(max-width: 640px) 46vw, 300px" />}
        <Stock product={product} />
      </a>
      <Heart product={product} />
      <span className="kind">{KINDS.find(([kind]) => kind === product.kind)![1]}</span>
      <a className="name" href={`#/p/${product.id}`}>{product.name}</a>
      <Price product={product} />
      <AddButton product={product} className="add" />
    </article>
  );
}

/** Tabs with a pill that slides to the chosen one. */
function Tabs({ options, chosen, onChoose, label }: { options: string[][]; chosen: string; onChoose: (value: string) => void; label: string }) {
  const box = useSlider<HTMLDivElement>(chosen);
  return (
    <div className="tabs" role="group" aria-label={label} ref={box}>
      {options.map(([value, text]) => <button key={value} aria-pressed={value === chosen} onClick={() => onChoose(value)}>{text}</button>)}
    </div>
  );
}

function Grid({ title, products, children }: { title: string; products: Product[]; children?: ReactNode }) {
  return (
    <section>
      <div className="grid-title"><h2>{title}</h2>{children}<span aria-live="polite">{products.length} {products.length === 1 ? 'product' : 'products'}</span></div>
      {products.length ? <div className="grid">{products.map((product) => <Card key={product.id} product={product} />)}</div>
        : <div className="empty"><h3>No products</h3><p>Nothing matches here. Try another category or a higher price.</p><a className="solid" href="#/">Back to home page</a></div>}
    </section>
  );
}

function CategoryBox() {
  return (
    <div className="box">
      <h2>Category</h2>
      {['clothing', 'footwear', 'accessories'].map((group) => (
        <details key={group} open={group === 'clothing'}>
          <summary>{group}</summary>
          {KINDS.filter(([, , of]) => of === group).map(([kind, label]) => <a key={kind} href={`#/c/${kind}`}>{label}</a>)}
        </details>
      ))}
    </div>
  );
}

/** `onFail` fails the delivery and opens the chat. */
function FailForm({ onFail, title }: { onFail: (reason: string, language: string) => Promise<void>; title: string }) {
  const [language, setLanguage] = useState('en');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = String(new FormData(event.currentTarget).get('reason'));
    setBusy(true);
    setError('');
    try {
      await onFail(reason, language);
    } catch (problem) {
      setError((problem instanceof Error && problem.message) || 'That did not work. Please try again.');
    }
    setBusy(false);
  }
  return (
    <form className="fail" onSubmit={submit}>
      <h3>{title}</h3>
      <label>Why did it fail?
        <select name="reason">{REASONS.map(([code, label]) => <option key={code} value={code}>{label}</option>)}</select>
      </label>
      <fieldset>
        <legend>Language</legend>
        <div className="languages">
          {LANGUAGES.map(([code, label]) => (
            <label key={code}><input type="radio" name="language" checked={language === code} onChange={() => setLanguage(code)} /><span>{label}</span></label>
          ))}
        </div>
      </fieldset>
      <button className="solid" disabled={busy}>{busy ? 'Contacting you…' : 'Fail this delivery'}</button>
      {error && <p className="problem" role="alert">{error}</p>}
    </form>
  );
}

function RescueBand({ onChat }: { onChat: (id: string) => void }) {
  async function tryIt(reason: string, language: string) {
    const product = onSale().find((one) => one.stock) ?? onSale()[0];
    const order = await placeOrder([{ id: product.id, qty: 1 }]);
    onChat((await failOrder(order.id, reason, language)).chat!);
  }
  return (
    <section className="rescue reveal" ref={reveal}>
      <div>
        <h2>Missed your delivery? Fix it over chat</h2>
        <p>If a cash on delivery order fails, Dellivery's AI agent messages you in your language, agrees a fix and updates the courier.</p>
        <div className="board">
          {[['Problem', PROBLEMS] as const, ['Fix', FIXES] as const].map(([label, words]) => (
            <div className="board-row" key={label}>
              <span>{label}</span>
              <SplitFlapText words={[...words]} padTo={13} cycleDelay={3200} flipsPerChar={5} fontSize="var(--flap)" gap="0.07em" tileRadius={4} tileColor="#0d3563" textColor="#ffd34d" />
            </div>
          ))}
        </div>
      </div>
      <FailForm onFail={tryIt} title="Try it without shopping" />
    </section>
  );
}

function Home({ onChat }: { onChat: (id: string) => void }) {
  const [group, setGroup] = useState(keptGroup);
  useEffect(() => { keptGroup = group; }, [group]);
  const products = group ? onSale().filter((product) => product.group === group) : FEATURED.map((id) => productById(id)!).filter((product) => !product.hidden);
  return (
    <>
      <Hero />
      <ul className="perks">
        {([['truck', 'Free shipping', 'On orders from ₹999'], ['check', 'Cash on delivery', 'Pay when it arrives'], ['chat', 'Missed it?', 'Fix the delivery over chat']] as const).map(([icon, title, text]) => (
          <li key={title} className="reveal" ref={reveal}><Icon name={icon} /><p><b>{title}</b>{text}</p></li>
        ))}
      </ul>
      <section className="popular">
        <h2>Explore Popular Categories</h2>
        <div className="tiles">
          {KINDS.map(([kind, label]) => (
            <a key={kind} href={`#/c/${kind}`} className="reveal" ref={reveal}>
              <span className="tile-photo"><Photo product={productById(COVERS[kind])!} sizes="150px" /></span>
              {label}<small>{onSale().filter((product) => product.kind === kind).length} products</small>
            </a>
          ))}
        </div>
      </section>
      <div className="promos">
        {PROMOS.map(({ title, link, product }) => (
          <a key={link} href={`#/c/${link}`} className="reveal" ref={reveal}>
            <div><h2>{title}</h2><p>From <b>{rupees(cheapest(link))}</b></p><span>Shop now →</span></div>
            <Photo product={productById(product)!} sizes="300px" />
          </a>
        ))}
      </div>
      <RescueBand onChat={onChat} />
      <div className="columns">
        <aside>
          <CategoryBox />
          <div className="box best">
            <h2>Best sellers</h2>
            {['run-shoe', 'linen-shirt', 'backpack', 'floral-dress'].map((id) => productById(id)!).map((product) => (
              <a key={product.id} href={`#/p/${product.id}`}><Photo product={product} sizes="58px" /><span>{product.name}<b>{rupees(product.price)}</b></span></a>
            ))}
          </div>
        </aside>
        <Grid title="Products" products={products}>
          <Tabs label="Product group" options={GROUPS} chosen={group} onChoose={(value) => rearrange(() => setGroup(value))} />
        </Grid>
      </div>
    </>
  );
}

function Crumbs({ children }: { children: ReactNode }) {
  return <p className="crumbs"><a href="#/">Home</a> <span aria-hidden="true">»</span> {children}</p>;
}

const PRICES: [string, string, string][] = [['Under ₹500', '', '499'], ['₹500 to ₹999', '500', '999'], ['₹1,000 to ₹1,999', '1000', '1999'], ['₹2,000 and more', '2000', '']];
/** What was chosen on each page, so it is still there after going back. */
const kept = new Map<string, typeof NO_FILTER>();
let keptGroup = '';
const NO_FILTER = { gender: '', min: '', max: '', sort: 'picks' };

function Listing({ title, products }: { title: string; products: Product[] }) {
  const [filter, setFilter] = useState(kept.get(title) ?? NO_FILTER);
  useEffect(() => { kept.set(title, filter); }, [title, filter]);
  const { gender, min, max, sort } = filter;
  const form = useRef<HTMLFormElement>(null);
  const change = (part: Partial<typeof NO_FILTER>) => rearrange(() => setFilter((old) => ({ ...old, ...part })));
  /** Buttons also write to the two price boxes, which the visitor can type in. */
  function setPrice(low: string, high: string) {
    (form.current!.elements.namedItem('min') as HTMLInputElement).value = low;
    (form.current!.elements.namedItem('max') as HTMLInputElement).value = high;
    change({ min: low, max: high });
  }
  const shown = products
    .filter((product) => product.price >= (Number(min) || 0) && product.price <= (Number(max) || Infinity) && (!gender || belongs(product, gender)))
    .sort(SORTS[sort][1]);
  const mixed = products.some((product) => product.gender === 'men') && products.some((product) => product.gender === 'women');
  return (
    <>
      <Crumbs>{title}</Crumbs>
      <div className="columns listing">
        <aside>
          <CategoryBox />
          <form className="box filter" ref={form} onSubmit={(event) => event.preventDefault()}>
            <h2>Price</h2>
            {PRICES.map(([label, low, high]) => {
              const on = min === low && max === high;
              return <button type="button" key={label} className="choice" aria-pressed={on} onClick={() => (on ? setPrice('', '') : setPrice(low, high))}><Icon name="check" />{label}</button>;
            })}
            <div>
              <label>Min (₹)<input name="min" inputMode="numeric" defaultValue={min} onChange={(event) => change({ min: event.target.value })} placeholder="0" /></label>
              <label>Max (₹)<input name="max" inputMode="numeric" defaultValue={max} onChange={(event) => change({ max: event.target.value })} placeholder="10000" /></label>
            </div>
            <button type="button" className="plain" onClick={() => { setPrice('', ''); change(NO_FILTER); }}>Reset all</button>
          </form>
        </aside>
        <Grid title={title} products={shown}>
          {mixed && <Tabs label="Made for" options={[['', 'All'], ['men', 'Men'], ['women', 'Women']]} chosen={gender} onChoose={(value) => change({ gender: value })} />}
          <select aria-label="Sort by" value={sort} onChange={(event) => change({ sort: event.target.value })}>
            {Object.entries(SORTS).map(([value, [label]]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </Grid>
      </div>
    </>
  );
}

function Gallery({ product }: { product: Product }) {
  const [view, setView] = useState(0);
  function follow(event: PointerEvent<HTMLElement>) { // The photo zooms in where the pointer is.
    const box = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty('--at', `${((event.clientX - box.left) / box.width) * 100}% ${((event.clientY - box.top) / box.height) * 100}%`);
  }
  return (
    <div className="gallery">
      <div className="gallery-main" onPointerMove={follow}><Photo key={view} product={product} view={view} eager alt={product.name} sizes="(max-width: 640px) 100vw, 600px" /></div>
      {product.photos > 1 && (
        <div className="thumbs">
          {Array.from({ length: product.photos }, (_, index) => (
            <button key={index} onClick={() => setView(index)} aria-pressed={index === view} aria-label={`Photo ${index + 1}`}><Photo product={product} view={index} sizes="76px" /></button>
          ))}
        </div>
      )}
    </div>
  );
}

const stars = (count: number) => '★'.repeat(count) + '☆'.repeat(5 - count);

function ReviewList({ product }: { product: Product }) {
  const [data, setData] = useState<Reviews>();
  const [mine, setMine] = useState({ stars: 5, text: '' });
  const [problem, setProblem] = useState('');
  const load = () => loadReviews(product.id).then(setData, () => {});
  useEffect(() => { load(); }, [product.id]);
  const send = async (count: number) => {
    try {
      await sendReview(product.id, count, mine.text);
      setProblem('');
      await load();
    } catch (error) {
      setProblem((error as Error).message);
    }
  };
  if (!data) return null;
  const written = data.list.some((one) => one.mine);
  return (
    <section className="panel reviews">
      <h2>Reviews{data.list.length > 0 && ` · ${data.average.toFixed(1)} out of 5`}</h2>
      {data.list.map((one) => (
        <article key={one.at}><b aria-label={`${one.stars} out of 5 stars`}>{stars(one.stars)}</b>{one.text && <p>{one.text}</p>}
          <small>{one.mine ? 'You' : 'A shopper'} · {new Date(one.at).toLocaleDateString([], { dateStyle: 'medium' })} {one.mine && <button className="plain" onClick={() => send(0)}>Delete</button>}</small></article>
      ))}
      {!data.list.length && <p className="note">No reviews yet. {!data.may && 'You can write one after this product was delivered to you.'}</p>}
      {data.may && (
        <form onSubmit={(event) => { event.preventDefault(); send(mine.stars); }}>
          <label>Your stars<select value={mine.stars} onChange={(event) => setMine({ ...mine, stars: Number(event.target.value) })}>{[5, 4, 3, 2, 1].map((one) => <option key={one} value={one}>{stars(one)}</option>)}</select></label>
          <label>Your review<textarea rows={2} maxLength={300} value={mine.text} onChange={(event) => setMine({ ...mine, text: event.target.value })} /></label>
          <button className="outline">{written ? 'Change my review' : 'Send review'}</button>
          {problem && <p className="problem" role="alert">{problem}</p>}
        </form>
      )}
    </section>
  );
}

function ProductPage({ product }: { product: Product }) {
  const { saved } = useShop();
  const isSaved = saved.includes(product.id);
  const near = (other: Product) => (other.kind === product.kind ? 0 : 1) + (other.gender === product.gender ? 0 : 1);
  const similar = onSale().filter((other) => other.group === product.group && other.id !== product.id).sort((a, b) => near(a) - near(b)).slice(0, 4);
  return (
    <>
      <Crumbs><a href={`#/c/${product.group}`}>{product.group}</a> <span aria-hidden="true">»</span> {product.name}</Crumbs>
      <section className="product" data-item>
        <Gallery product={product} />
        <div className="facts">
          <h1>{product.name}</h1>
          <p>{product.about}</p>
          <Price product={product} />
          <Stock product={product} />
          <p className="cod"><Icon name="truck" /> Cash on delivery available</p>
          <p className="cod"><Icon name="chat" /> If the delivery fails, you can fix it over chat</p>
          <div className="buttons">
            <button className="solid" disabled={!canAdd(product)} onClick={() => { addToCart(product.id); go('checkout'); }}>Buy now</button>
            <AddButton product={product} className="outline" />
            <button className="outline" onClick={() => toggleSaved(product.id)} aria-pressed={isSaved}>{isSaved ? 'Saved' : 'Save'}</button>
          </div>
        </div>
      </section>
      <ReviewList product={product} />
      <Grid title="You may also like" products={similar} />
    </>
  );
}

function Steps({ at }: { at: number }) {
  return (
    <ol className="progress">
      {['Cart', 'Checkout', 'Order summary'].map((step, index) => <li key={step} className={index <= at ? 'done' : ''}><Icon name="check" />{step}</li>)}
    </ol>
  );
}

function Totals({ cost, children }: { cost: Pick<ShopOrder, 'subtotal' | 'discount' | 'shipping' | 'codFee' | 'total' | 'coupon'>; children?: ReactNode }) {
  const { subtotal, discount, coupon, shipping, codFee, total } = cost;
  return (
    <div className="panel totals">
      <h2>Order Summary</h2>
      <p><span>Subtotal</span><span>{rupees(subtotal)}</span></p>
      {!!discount && <p className="saving"><span>Discount{coupon && ` (${coupon})`}</span><span>−{rupees(discount)}</span></p>}
      <p><span>Shipping</span><span>{shipping ? rupees(shipping) : 'Free'}</span></p>
      <p><span>Cash handling</span><span>{rupees(codFee)}</span></p>
      <p className="total"><span>Total</span><b className="tick" key={total}>{rupees(total)}</b></p>
      {children}
    </div>
  );
}

/** A placed order keeps the price it was bought at. */
function Lines({ lines, change }: { lines: (CartLine & { price?: number })[]; change?: boolean }) {
  return (
    <ul className="lines">
      {lines.map(({ id, qty, price }) => ({ product: productById(id)!, qty, price })).map(({ product, qty, price }) => (
        <li key={product.id} data-move={product.id}>
          <Photo product={product} sizes="60px" />
          <a href={`#/p/${product.id}`}>{product.name}</a>
          {change ? (
            <span className="qty">
              <button onClick={() => (qty > 1 ? setQty(product.id, qty - 1) : rearrange(() => setQty(product.id, 0)))} aria-label={`One less ${product.name}`}>−</button>
              <span className="tick" key={qty}>{qty}</span>
              <button onClick={() => setQty(product.id, qty + 1)} disabled={!canAdd(product, qty + 1)} aria-label={`One more ${product.name}`}>+</button>
            </span>
          ) : <span>× {qty}</span>}
          <b>{rupees((price ?? product.price) * qty)}</b>
        </li>
      ))}
    </ul>
  );
}

const ADDRESS = [['Full name', 'Demo Customer'], ['Phone number', '90000 00000'], ['PIN code', '400013'], ['City', 'Mumbai'], ['Address', '108, Civil Lines']];

type Coupon = Awaited<ReturnType<typeof tryCode>>;

/** Checks the code again whenever the cart changes. */
function useCoupon(cart: CartLine[], code: string) {
  const [coupon, setCoupon] = useState<Coupon | null>(null);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    let current = true;
    if (!code || !cart.length) { setCoupon(null); return; }
    tryCode(code).then((found) => { if (current) { setCoupon(found); setProblem(''); } }, (error: Error) => {
      if (!current) return;
      setCoupon(null);
      setProblem(error.message);
      setCode('');
    });
    return () => { current = false; };
  }, [cart, code]);
  return { coupon, problem };
}

function CouponBox({ coupon, problem }: { coupon: Coupon | null; problem: string }) {
  const [typed, setTyped] = useState('');
  if (coupon) {
    return <div className="coupon"><p><span><Icon name="check" /> {coupon.code}: {coupon.percent}% off</span><button className="plain" onClick={() => setCode('')}>Remove</button></p>{coupon.without.length > 0 && <small>Not on: {coupon.without.join(', ')}</small>}</div>;
  }
  return (
    <form className="coupon" onSubmit={(event) => { event.preventDefault(); if (typed.trim()) setCode(typed.trim().toUpperCase()); setTyped(''); }}>
      <div><input value={typed} onChange={(event) => setTyped(event.target.value)} placeholder="Coupon code" aria-label="Coupon code" maxLength={30} /><button className="outline">Use</button></div>
      {problem && <small className="problem" role="alert">{problem}</small>}
    </form>
  );
}

function Checkout() {
  const { cart, code } = useShop();
  const { coupon, problem } = useCoupon(cart, code);
  useEffect(() => { if (cart.length) reachCheckout(); }, []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function order() {
    setBusy(true);
    setError('');
    try {
      go(`order/${(await placeOrder(cart)).id}`);
    } catch (problem) {
      setError((problem as Error).message);
      setBusy(false);
      loadPrices().catch(() => {}); // The price or the stock may have changed.
    }
  }
  if (!cart.length) {
    return <div className="empty"><h2>Your cart is empty</h2><p>Add a product, then come back here to order it.</p><a className="solid" href="#/">Continue shopping</a></div>;
  }
  return (
    <>
      <Steps at={1} />
      <div className="checkout">
        <div>
          <section className="panel">
            <h2>Items in Cart ({count(cart)})</h2>
            <Lines lines={cart} change />
          </section>
          <section className="panel">
            <h2>Delivery Details</h2>
            <p className="note">This is a demo, so every order goes to this test address.</p>
            <dl className="address">{ADDRESS.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
          </section>
          <h2>Payment Method</h2>
          <div className="payment"><Icon name="check" /><p><b>Cash on Delivery (COD)</b>Pay when it arrives. ₹15 handling fee. No real money is taken.</p></div>
        </div>
        <Totals cost={{ ...priceCart(cart, onSale(), () => coupon?.discount ?? 0), coupon: coupon?.code }}>
          <CouponBox coupon={coupon} problem={problem} />
          <button className="solid dark" disabled={busy} onClick={order}>{busy ? 'Placing your order…' : 'Place order'}</button>
          {error && <p className="problem" role="alert">{error}</p>}
        </Totals>
      </div>
    </>
  );
}

const PROGRESS: Record<string, string> = {
  open: 'Delivery failed. We are fixing it with you in chat',
  resolved: 'Fixed. The courier has your update',
  closed: 'Chat closed',
  needs_ops: 'A person from Dellivery is helping you',
  opted_out: 'You asked us to stop messaging',
};

function useChatStatus(chat?: string) {
  const [status, setStatus] = useState('');
  useEffect(() => {
    if (!chat) return;
    const read = async () => {
      const response = await fetch(`/api/chat/${chat}`).catch(() => null);
      if (response?.ok) setStatus(((await response.json()) as { status: string }).status);
    };
    read();
    const timer = setInterval(() => document.hidden || read(), 5000);
    return () => clearInterval(timer);
  }, [chat]);
  return status;
}

const STEP: Record<ShopOrder['status'], string> = {
  new: 'Order placed', packed: 'Packed', shipped: 'Out for delivery', delivered: 'Delivered',
  failed: 'Delivery attempt failed', returned: 'Returned to the shop', cancelled: 'Cancelled by the shop',
};
const BAD: ShopOrder['status'][] = ['failed', 'cancelled'];

function OrderPage({ order, onChat, whatsapp }: { order: ShopOrder; onChat: (id: string) => void; whatsapp: string | null }) {
  const status = useChatStatus(order.chat ?? undefined);
  const failed = order.status === 'failed';
  const canFail = ['new', 'packed', 'shipped'].includes(order.status);
  const [justPlaced] = useState(() => canFail && Date.now() - order.at < 8000);
  useEffect(() => { // The merchant moves the order along in the dashboard.
    const read = () => { refreshOrder(order.id).catch(() => {}); };
    read();
    const timer = setInterval(() => document.hidden || read(), 5000);
    return () => clearInterval(timer);
  }, [order.id]);
  return (
    <>
      <Steps at={2} />
      <div className="checkout">
        <div>
          <section className="panel">
            {justPlaced && canFail && <p className="placed"><svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="22" /><path d="M14 25l7 7 14-15" /></svg> Thank you. Your order is placed.</p>}
            <h1>Order {order.id}</h1>
            <p className="note">Placed {new Date(order.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</p>
            <ol className="track" aria-live="polite">
              {order.history.map((step, index) => (
                <li key={index} className={BAD.includes(step.status) ? 'bad' : 'done'}>{STEP[step.status]}
                  <small>{new Date(step.at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}{step.status === 'failed' && order.awb && ` · Tracking number ${order.awb}`}</small>
                </li>
              ))}
              {failed && <li className={status === 'resolved' ? 'done' : 'now'}>{PROGRESS[status] ?? 'Checking…'}</li>}
              {order.status === 'new' && <li className="now">The shop is packing your order</li>}
              {order.status === 'packed' && <li className="now">Waiting for the courier</li>}
            </ol>
            <div className="buttons">
              {order.chat && <button className="solid" onClick={() => onChat(order.chat!)}>Open the chat</button>}
              {whatsapp && <a className="outline" href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(`Send me news about order ${order.id}`)}`} target="_blank" rel="noopener"><Icon name="chat" /> Get news on WhatsApp</a>}
            </div>
          </section>
          <section className="panel"><h2>Items</h2><Lines lines={order.lines} /></section>
        </div>
        <div>
          <Totals cost={order} />
          {canFail && (
            <div className="panel">
              <FailForm title="Demo: what if the delivery fails?" onFail={async (reason, language) => onChat((await failOrder(order.id, reason, language)).chat!)} />
            </div>
          )}
        </div>
      </div>
    </>
  );
}

function Orders() {
  const { orders } = useShop();
  if (!orders.length) return <div className="empty"><h1>No orders yet</h1><p>Orders you place in this browser appear here.</p><a className="solid" href="#/">Start shopping</a></div>;
  return (
    <section className="panel orders">
      <h1>Your Orders</h1>
      {orders.map((order) => (
        <a key={order.id} href={`#/order/${order.id}`}>
          <b>{order.id}</b>
          <span>{order.lines.map(({ id }) => <Photo key={id} product={productById(id)!} sizes="40px" />)}{order.lines.map(({ id }) => productById(id)!.name).join(', ')}</span>
          <em className={BAD.includes(order.status) ? 'bad' : ''}>{STEP[order.status]}</em>
          <b>{rupees(order.total)}</b>
        </a>
      ))}
    </section>
  );
}

/** The merchant's offer for this browser. It comes back after a reload, until it is used or it ends. */
function OfferBar({ offer, onClose }: { offer: Offer; onClose: () => void }) {
  const product = productById(offer.product);
  if (!product) return null;
  return (
    <aside className="offer" aria-label="Your offer">
      <Photo product={product} sizes="56px" />
      <p>{offer.text}</p>
      <a className="solid" href={`#/offer/${offer.code}/${product.id}`} onClick={onClose}>Use {offer.percent}% off</a>
      <button className="offer-close" onClick={onClose} aria-label="Close the offer"><Icon name="close" /></button>
    </aside>
  );
}

function Footer() {
  return (
    <footer className="shop-footer">
      <div className="directory">
        <h2>Brand directory</h2>
        {['clothing', 'footwear', 'accessories'].map((group) => (
          <p key={group}><b>{group}:</b> {KINDS.filter(([, , of]) => of === group).map(([kind, label]) => <a key={kind} href={`#/c/${kind}`}>{label}</a>)}</p>
        ))}
      </div>
      <div className="footer-columns">
        <div><h2>Popular categories</h2>{NAV.slice(1).map(([label, path]) => <a key={path} href={`#/c/${path}`}>{label}</a>)}</div>
        <div><h2>Your shopping</h2><a href="#/orders">Orders</a><a href="#/saved">Saved products</a><a href="#/checkout">Cart</a></div>
        <div><h2>For the merchant</h2><a href="/console">Merchant dashboard</a><a href={REPO}>Source code</a></div>
      </div>
      <p>Demo shop for India AI Open 2026. Nothing here is for sale, and deliveries use a test system. Photos: <a href="https://www.shopify.com/stock-photos">Burst by Shopify</a>.</p>
    </footer>
  );
}

export function App() {
  const [page, argument = '', extra = ''] = useRoute();
  const { saved, orders, code } = useShop();
  useEffect(() => { loadPrices().catch(() => {}); }, [page]);
  const [offer, setOffer] = useState<Offer | null>(null);
  const [whatsapp, setWhatsapp] = useState<string | null>(null);
  const [closed, setClosed] = useState('');
  useEffect(() => {
    const read = () => { loadOffer().then((found) => { setOffer(found.offer); setWhatsapp(found.whatsapp); }).catch(() => {}); };
    read();
    const timer = setInterval(() => document.hidden || read(), 20_000);
    return () => clearInterval(timer);
  }, [page]);
  useEffect(() => {
    if (page === 'offer') { // A link from a message: it puts the code in and opens the product.
      setCode(argument.toUpperCase());
      location.replace(`#/p/${encodeURIComponent(extra)}`);
    } else if (page === 'p' && argument) visit({ product: argument });
  }, [page, argument, extra]);
  const [open, setOpen] = useState(false);
  const [chat, setChat] = useState<string | null>(null);
  const openChat = (id: string) => {
    setChat(id);
    setOpen(true);
  };

  const product = productById(argument);
  const order = orders.find((one) => one.id === argument);
  let content: ReactNode;
  if (page === 'c') {
    const label = KINDS.find(([kind]) => kind === argument)?.[1] ?? NAV.find(([, path]) => path === argument)?.[0] ?? 'Products';
    content = <Listing key={argument} title={label} products={onSale().filter((one) => belongs(one, argument))} />;
  } else if (page === 'search') content = <Listing key={argument} title={`Results for “${argument}”`} products={searchProducts(argument).filter((one) => !one.hidden)} />;
  else if (page === 'saved') content = <Grid title="Saved products" products={onSale().filter((one) => saved.includes(one.id))} />;
  else if (page === 'p' && product) content = <ProductPage key={product.id} product={product} />;
  else if (page === 'checkout') content = <Checkout />;
  else if (page === 'orders') content = <Orders />;
  else if (page === 'order' && order) content = <OrderPage key={order.id} order={order} onChat={openChat} whatsapp={whatsapp} />;
  else content = <Home onChat={openChat} />;

  return (
    <div className="shop">
      <Header page={page === 'c' ? argument : page} />
      {offer && closed !== offer.code && code !== offer.code && <OfferBar offer={offer} onClose={() => setClosed(offer.code)} />}
      <main>{content}</main>
      <Footer />
      <Added />
      <Assistant open={open} chat={chat} onToggle={() => setOpen(!open)} onShopping={() => setChat(null)} onProduct={(id) => go(`p/${id}`)} />
    </div>
  );
}
