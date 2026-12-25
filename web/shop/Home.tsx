import { productById } from '../../src/catalogue';
import { RETURN_DAYS } from '../../src/returns';
import { Shelf } from './cards';
import { bestSellers, filtered, find, NO_FILTER, picksFor } from './find';
import { Icon, Photo } from './media';
import { reveal } from './motion';
import { belongs, FREE_FROM, KINDS, LANGUAGES, plural, rupees } from './names';
import { DemoTile, RescueBand } from './Rescue';
import { onSale, useShop } from './store';
import './home.css';

const PROMOS = [
  { title: 'Bags that go with everything', link: 'bag', product: 'red-bag' },
  { title: 'Jackets for the cold months', link: 'jacket', product: 'wind-jacket' },
];
/** The team's choice. What the merchant adds comes before these. */
const NEW_IN = ['green-dress', 'maroon-shirt', 'chunky-shoe', 'tan-bag', 'wind-jacket', 'black-watch', 'boho-dress', 'navy-shoe'];
const WISHES = ["Men's shirts under ₹800", 'Something for a beach trip', 'Where is my order?'];
const ROW = 10;

function From({ place }: { place: string }) {
  const prices = onSale().filter((product) => belongs(product, place)).map(({ price }) => price);
  return prices.length ? <p>From <b>{rupees(Math.min(...prices))}</b></p> : null;
}

function Hero({ onAsk, onChat }: { onAsk: () => void; onChat: (id: string) => void }) {
  return (
    <section className="hero" aria-label="Welcome">
      <div className="hero-main">
        <img src="/photos/hero-fashion.webp" alt="" width="1600" height="696" fetchPriority="high" />
        <h1>Order today. Pay when it arrives.</h1>
        <p>Clothes, shoes and bags for every day. If you miss the delivery, our AI agent fixes it with you.</p>
        <div><a className="pill" href="#/c/all?sort=best">See best sellers</a><button className="pill ghost" onClick={onAsk}><Icon name="spark" /> Ask Shopi</button></div>
      </div>
      <DemoTile onChat={onChat} />
      <a className="hero-side" href="#/c/footwear">
        <img src="/photos/hero-shoes.webp" alt="" width="1600" height="696" />
        <h2>Shoes that keep up</h2>
        <From place="footwear" />
      </a>
    </section>
  );
}

function Safe() {
  return (
    <ul className="perks" aria-label="Why it is safe to order here">
      {([
        ['cash', 'Pay when it arrives', 'Cash on delivery for every order'],
        ['back', 'Easy return', `Ask within ${RETURN_DAYS} days after the delivery`],
        ['chat', 'Help in your language', LANGUAGES.map(([, name]) => name).join(', ')],
        ['truck', 'Free delivery', `On orders from ${rupees(FREE_FROM)}`],
      ] as const).map(([icon, title, text]) => (
        <li key={title} className="reveal" ref={reveal}><Icon name={icon} /><p><b>{title}</b>{text}</p></li>
      ))}
    </ul>
  );
}

/** A real question with the answer that the shop's own search gives right now. */
function Helper({ onAsk }: { onAsk: (question: string) => void }) {
  const found = find(WISHES[0], onSale()).slice(0, 2);
  return (
    <section className="helper reveal" ref={reveal}>
      <div>
        <h2>Tell Shopi what you need</h2>
        <p>Shopi is our AI helper. It finds products, changes your cart, looks for a coupon and tells you where your order is.</p>
        <div className="wishes">{WISHES.map((wish) => <button key={wish} onClick={() => onAsk(wish)}>{wish}<Icon name="right" /></button>)}</div>
      </div>
      <div className="helper-chat" aria-hidden="true">
        <p className="mine">{WISHES[0]}</p>
        <div><p>{found.length ? 'I found these for you:' : 'Nothing fits right now. Try another price.'}</p>
          {found.map((product) => <span key={product.id}><Photo product={product} sizes="52px" /><b>{product.name}</b>{rupees(product.price)}</span>)}
        </div>
      </div>
    </section>
  );
}

export function Home({ onAsk, onChat }: { onAsk: (question?: string) => void; onChat: (id: string) => void }) {
  const { viewed } = useShop();
  const products = onSale();
  const pick = (ids: string[]) => ids.flatMap((id) => products.find((product) => product.id === id) ?? []);
  const own = products.filter(({ id }) => id.startsWith('own-')).reverse();
  const last = productById(viewed[0]);
  return (
    <>
      <Hero onAsk={() => onAsk()} onChat={onChat} />
      <Safe />
      <section className="popular">
        <h2>Shop by kind</h2>
        <div className="tiles">
          {KINDS.map(({ kind, label, cover }) => (
            <a key={kind} href={`#/c/${kind}`} className="reveal" ref={reveal}>
              <span className="tile-photo"><Photo product={{ id: cover }} sizes="150px" /></span>
              {label}<small>{plural(products.filter((product) => product.kind === kind).length, 'product')}</small>
            </a>
          ))}
        </div>
      </section>
      <Shelf title="Picked for you" note={last && `Because you looked at ${last.name}`} products={picksFor(viewed, products, ROW)} />
      <Shelf title="Best sellers" note="Counted from the orders in this shop" link="#/c/all?sort=best" products={bestSellers(products)} />
      <Helper onAsk={onAsk} />
      <Shelf title="New in the shop" products={[...own, ...pick(NEW_IN)].slice(0, ROW)} />
      <div className="promos">
        {PROMOS.map(({ title, link, product }) => (
          <a key={link} href={`#/c/${link}`} className="reveal" ref={reveal}>
            <div><h2>{title}</h2><From place={link} /><span>Shop now</span></div>
            <Photo product={{ id: product }} sizes="300px" />
          </a>
        ))}
      </div>
      <Shelf title={`Under ${rupees(FREE_FROM)}`} link={`#/c/all?max=${FREE_FROM - 1}`} products={filtered(products, { ...NO_FILTER, max: FREE_FROM - 1, stock: true, sort: 'off' }).slice(0, ROW)} />
      <RescueBand onChat={onChat} />
      <Shelf title="You looked at" products={pick(viewed)} />
    </>
  );
}
