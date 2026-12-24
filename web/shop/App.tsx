/** The demo shop: browse, order cash on delivery, then see a failed delivery being rescued. */

import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { MAX_QTY, priceCart, PRODUCTS, productById, searchProducts, type CartLine, type Kind, type Product } from '../../src/catalogue';
import SplitFlapText from '../react-bits/SplitFlapText';
import { Art, Icon } from './art';
import { Assistant } from './Assistant';
import { addOrder, addToCart, placeOrder, setQty, toggleSaved, updateOrder, useShop, type Order } from './store';

const REPO = 'https://github.com/AbhishekHosamani123/dellivery-ndr-rescue';

const NAV = [['Home', ''], ["Men's", 'men'], ["Women's", 'women'], ['Clothing', 'clothing'], ['Footwear', 'footwear'], ['Accessories', 'accessories']];

const KINDS: [Kind, string, string][] = [
  ['shirt', 'Shirts', 'clothing'], ['t-shirt', 'T-Shirts', 'clothing'], ['jeans', 'Jeans', 'clothing'], ['jacket', 'Jackets', 'clothing'],
  ['dress', 'Dresses', 'clothing'], ['sneaker', 'Sneakers', 'footwear'], ['formal-shoe', 'Formal Shoes', 'footwear'],
  ['bag', 'Bags', 'accessories'], ['watch', 'Watches', 'accessories'],
];

const SLIDES = [
  { badge: 'New season', title: 'Trending Footwear & Sneakers', from: 1299, link: 'footwear', button: 'Explore now', product: 'court-shoe', look: 'red' },
  { badge: 'Work and weekend', title: 'Watches, Bags & Accessories', from: 499, link: 'accessories', button: 'View collection', product: 'steel-watch', look: 'grey' },
  { badge: 'Everyday style', title: "Men's & Women's Fashion", from: 349, link: 'clothing', button: 'Shop now', product: 'wrap-dress', look: 'blue' },
];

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
const count = (lines: CartLine[]) => lines.reduce((sum, line) => sum + line.qty, 0);

function useRoute(): string[] {
  const read = () => location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const change = () => {
      setRoute(read());
      scrollTo(0, 0);
    };
    addEventListener('hashchange', change);
    return () => removeEventListener('hashchange', change);
  }, []);
  return route;
}

/** Fails a delivery in the TMS sandbox and returns the chat the agent has started. */
async function failDelivery(lines: CartLine[], reason: string, language: string): Promise<{ id: string; awb: string }> {
  const response = await fetch('/api/demo', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lines, reason, language }),
  });
  const body = (await response.json()) as { id: string; awb: string; error?: string };
  if (!response.ok) throw new Error(body.error);
  return body;
}

function Header({ page }: { page: string }) {
  const { cart, saved } = useShop();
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
        <a href="/console">Ops console</a>
      </div>
      <div className="brandbar">
        <a className="logo" href="#/"><Icon name="spark" /> Shopi</a>
        <form className="search" onSubmit={search} role="search">
          <input name="q" placeholder="Enter your product name…" aria-label="Search products" />
          <button aria-label="Search"><Icon name="search" /></button>
        </form>
        <div className="shortcuts">
          <a href="#/orders" aria-label="Your orders"><Icon name="user" /></a>
          <a href="#/saved" aria-label={`Saved products, ${saved.length}`}><Icon name="heart" />{saved.length > 0 && <b>{saved.length}</b>}</a>
          <a href="#/checkout" aria-label={`Cart, ${count(cart)} items`}><Icon name="bag" />{cart.length > 0 && <b>{count(cart)}</b>}</a>
        </div>
      </div>
      <nav className="menu" aria-label="Categories">
        {NAV.map(([label, path]) => <a key={label} href={path ? `#/c/${path}` : '#/'} aria-current={page === path ? 'page' : undefined}>{label}</a>)}
        <a href="#/orders" aria-current={page === 'orders' ? 'page' : undefined}>Orders</a>
      </nav>
    </header>
  );
}

function Hero() {
  const [at, setAt] = useState(0);
  const [paused, setPaused] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    if (paused) return;
    const timer = setInterval(() => setAt((now) => (now + 1) % SLIDES.length), 6000);
    return () => clearInterval(timer);
  }, [paused]);
  const show = (index: number) => {
    setPaused(true);
    setAt((index + SLIDES.length) % SLIDES.length);
  };
  const slide = SLIDES[at];
  const product = productById(slide.product)!;
  return (
    <section className={`hero-slide ${slide.look}`} aria-label="Featured">
      <div className="hero-text">
        <span className="badge">{slide.badge}</span>
        <h1>{slide.title}</h1>
        <p>Starting at <b>{rupees(slide.from)}</b></p>
        <a className="pill" href={`#/c/${slide.link}`}>{slide.button} →</a>
      </div>
      <Art kind={product.kind} colour={product.colour} />
      <button className="arrow before" onClick={() => show(at - 1)} aria-label="Previous slide"><Icon name="left" /></button>
      <button className="arrow after" onClick={() => show(at + 1)} aria-label="Next slide"><Icon name="right" /></button>
      <div className="dots">
        {SLIDES.map((one, index) => <button key={one.title} onClick={() => show(index)} aria-label={`Slide ${index + 1}`} aria-current={index === at} />)}
      </div>
    </section>
  );
}

function Card({ product }: { product: Product }) {
  const { saved } = useShop();
  const isSaved = saved.includes(product.id);
  return (
    <article className="card">
      <a className="picture" href={`#/p/${product.id}`} tabIndex={-1} aria-hidden="true"><Art kind={product.kind} colour={product.colour} /></a>
      <button className={`save ${isSaved ? 'on' : ''}`} onClick={() => toggleSaved(product.id)} aria-pressed={isSaved} aria-label={`Save ${product.name}`}><Icon name="heart" /></button>
      <span className="kind">{KINDS.find(([kind]) => kind === product.kind)![1]}</span>
      <a className="name" href={`#/p/${product.id}`}>{product.name}</a>
      <p className="price"><b>{rupees(product.price)}</b> <s>{rupees(product.was)}</s></p>
      <button className="add" onClick={() => addToCart(product.id)}>Add to cart</button>
    </article>
  );
}

function Grid({ title, products }: { title: string; products: Product[] }) {
  return (
    <section>
      <div className="grid-title"><h2>{title}</h2><span>{products.length} {products.length === 1 ? 'product' : 'products'}</span></div>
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

function FailForm({ lines, onFailed, title }: { lines: CartLine[]; onFailed: (chat: { id: string; awb: string }) => void; title: string }) {
  const [language, setLanguage] = useState('en');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = String(new FormData(event.currentTarget).get('reason'));
    setBusy(true);
    setError('');
    try {
      onFailed(await failDelivery(lines, reason, language));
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
  const lines = [{ id: 'linen-shirt', qty: 1 }];
  function failed({ id, awb }: { id: string; awb: string }) {
    addOrder({ id: `SH${Date.now().toString().slice(-8)}`, lines, total: priceCart(lines).total, placedAt: Date.now(), chat: id, awb });
    onChat(id);
  }
  return (
    <section className="rescue">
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
      <FailForm lines={lines} onFailed={failed} title="Try it without shopping" />
    </section>
  );
}

function Home({ onChat }: { onChat: (id: string) => void }) {
  return (
    <>
      <Hero />
      <section className="popular">
        <h2>Explore Popular Categories</h2>
        <div className="tiles">
          {KINDS.map(([kind, label]) => {
            const products = PRODUCTS.filter((product) => product.kind === kind);
            return (
              <a key={kind} href={`#/c/${kind}`}>
                <Art kind={kind} colour={products[0].colour} />
                <span>{label}<small>Show all</small></span><b>{products.length}</b>
              </a>
            );
          })}
        </div>
      </section>
      <RescueBand onChat={onChat} />
      <div className="columns">
        <aside>
          <CategoryBox />
          <div className="box best">
            <h2>Best sellers</h2>
            {['run-shoe', 'linen-shirt', 'backpack', 'wrap-dress'].map((id) => productById(id)!).map((product) => (
              <a key={product.id} href={`#/p/${product.id}`}><Art kind={product.kind} colour={product.colour} /><span>{product.name}<b>{rupees(product.price)}</b></span></a>
            ))}
          </div>
        </aside>
        <Grid title="Products" products={PRODUCTS} />
      </div>
    </>
  );
}

function Crumbs({ children }: { children: ReactNode }) {
  return <p className="crumbs"><a href="#/">Home</a> <span aria-hidden="true">»</span> {children}</p>;
}

function Listing({ title, products }: { title: string; products: Product[] }) {
  const [min, setMin] = useState('');
  const [max, setMax] = useState('');
  const shown = products.filter((product) => product.price >= (Number(min) || 0) && product.price <= (Number(max) || Infinity));
  return (
    <>
      <Crumbs>{title}</Crumbs>
      <div className="columns">
        <aside>
          <CategoryBox />
          <div className="box filter">
            <h2>Filters</h2>
            <div>
              <label>Min (₹)<input inputMode="numeric" value={min} onChange={(event) => setMin(event.target.value)} placeholder="0" /></label>
              <label>Max (₹)<input inputMode="numeric" value={max} onChange={(event) => setMax(event.target.value)} placeholder="10000" /></label>
            </div>
            <button className="plain" onClick={() => { setMin(''); setMax(''); }}>Reset all</button>
          </div>
        </aside>
        <Grid title={title} products={shown} />
      </div>
    </>
  );
}

function ProductPage({ product }: { product: Product }) {
  const { saved } = useShop();
  const isSaved = saved.includes(product.id);
  const similar = PRODUCTS.filter((other) => other.group === product.group && other.id !== product.id).slice(0, 4);
  return (
    <>
      <Crumbs><a href={`#/c/${product.group}`}>{product.group}</a> <span aria-hidden="true">»</span> {product.name}</Crumbs>
      <section className="product">
        <div className="picture"><Art kind={product.kind} colour={product.colour} /></div>
        <div>
          <h1>{product.name}</h1>
          <p>{product.about}</p>
          <p className="price"><b>{rupees(product.price)}</b> <s>{rupees(product.was)}</s></p>
          <p className="cod"><Icon name="truck" /> Cash on delivery available</p>
          <div className="buttons">
            <button className="solid" onClick={() => { addToCart(product.id); go('checkout'); }}>Buy now</button>
            <button className="outline" onClick={() => addToCart(product.id)}>Add to cart</button>
            <button className="outline" onClick={() => toggleSaved(product.id)} aria-pressed={isSaved}>{isSaved ? 'Saved' : 'Save'}</button>
          </div>
        </div>
      </section>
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

function Totals({ lines, children }: { lines: CartLine[]; children?: ReactNode }) {
  const { subtotal, shipping, codFee, total } = priceCart(lines);
  return (
    <div className="panel totals">
      <h2>Order Summary</h2>
      <p><span>Subtotal</span><span>{rupees(subtotal)}</span></p>
      <p><span>Shipping</span><span>{shipping ? rupees(shipping) : 'Free'}</span></p>
      <p><span>Cash handling</span><span>{rupees(codFee)}</span></p>
      <p className="total"><span>Total</span><b>{rupees(total)}</b></p>
      {children}
    </div>
  );
}

function Lines({ lines, change }: { lines: CartLine[]; change?: boolean }) {
  return (
    <ul className="lines">
      {priceCart(lines).items.map(({ product, qty }) => (
        <li key={product.id}>
          <Art kind={product.kind} colour={product.colour} />
          <a href={`#/p/${product.id}`}>{product.name}</a>
          {change ? (
            <span className="qty">
              <button onClick={() => setQty(product.id, qty - 1)} aria-label={`One less ${product.name}`}>−</button>
              {qty}
              <button onClick={() => setQty(product.id, qty + 1)} disabled={qty >= MAX_QTY} aria-label={`One more ${product.name}`}>+</button>
            </span>
          ) : <span>× {qty}</span>}
          <b>{rupees(product.price * qty)}</b>
        </li>
      ))}
    </ul>
  );
}

const ADDRESS = [['Full name', 'Demo Customer'], ['Phone number', '90000 00000'], ['PIN code', '400013'], ['City', 'Mumbai'], ['Address', '108, Civil Lines']];

function Checkout() {
  const { cart } = useShop();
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
        <Totals lines={cart}>
          <button className="solid dark" onClick={() => go(`order/${placeOrder(priceCart(cart).total)}`)}>Place order</button>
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

function OrderPage({ order, onChat }: { order: Order; onChat: (id: string) => void }) {
  const status = useChatStatus(order.chat);
  return (
    <>
      <Steps at={2} />
      <div className="checkout">
        <div>
          <section className="panel">
            <h1>Order {order.id}</h1>
            <p className="note">Placed {new Date(order.placedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</p>
            <ol className="track">
              <li className="done">Order placed</li>
              <li className="done">Out for delivery</li>
              {order.chat && <li className="bad">Delivery attempt failed{order.awb && <small>Tracking number {order.awb}</small>}</li>}
              {order.chat && <li className={status === 'resolved' ? 'done' : 'now'} aria-live="polite">{PROGRESS[status] ?? 'Checking…'}</li>}
            </ol>
            {order.chat && <button className="solid" onClick={() => onChat(order.chat!)}>Open the chat</button>}
          </section>
          <section className="panel"><h2>Items</h2><Lines lines={order.lines} /></section>
        </div>
        <div>
          <Totals lines={order.lines} />
          {!order.chat && (
            <div className="panel">
              <FailForm lines={order.lines} title="Demo: what if the delivery fails?" onFailed={({ id, awb }) => {
                updateOrder(order.id, { chat: id, awb });
                onChat(id);
              }} />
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
          <span>{priceCart(order.lines).items.map(({ product }) => product.name).join(', ')}</span>
          <em className={order.chat ? 'bad' : ''}>{order.chat ? 'Delivery failed' : 'Out for delivery'}</em>
          <b>{rupees(order.total)}</b>
        </a>
      ))}
    </section>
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
        <div><h2>For Dellivery</h2><a href="/console">Ops console</a><a href={REPO}>Source code</a></div>
      </div>
      <p>Demo shop for India AI Open 2026. Nothing here is for sale, and deliveries use a test system.</p>
    </footer>
  );
}

export function App() {
  const [page, argument = ''] = useRoute();
  const { saved, orders } = useShop();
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
    content = <Listing key={argument} title={label} products={PRODUCTS.filter((one) =>
      one.kind === argument || one.group === argument || one.gender === argument || (one.gender === 'all' && /^(wo)?men$/.test(argument)))} />;
  } else if (page === 'search') content = <Listing key={argument} title={`Results for “${argument}”`} products={searchProducts(argument)} />;
  else if (page === 'saved') content = <Grid title="Saved products" products={PRODUCTS.filter((one) => saved.includes(one.id))} />;
  else if (page === 'p' && product) content = <ProductPage product={product} />;
  else if (page === 'checkout') content = <Checkout />;
  else if (page === 'orders') content = <Orders />;
  else if (page === 'order' && order) content = <OrderPage key={order.id} order={order} onChat={openChat} />;
  else content = <Home onChat={openChat} />;

  return (
    <div className="shop">
      <Header page={page === 'c' ? argument : page} />
      <main>{content}</main>
      <Footer />
      <Assistant open={open} chat={chat} onToggle={() => setOpen(!open)} onShopping={() => setChat(null)} onProduct={(id) => go(`p/${id}`)} />
    </div>
  );
}
