/** The demo shop: which page is shown, and what lies over every page. */

import { useEffect, useState, type ReactNode } from 'react';
import { productById } from '../../src/catalogue';
import { Account } from './Account';
import { Added } from './Added';
import { Assistant } from './Assistant';
import { Call } from './Call';
import { Empty } from './cards';
import { Cart } from './CartPage';
import { Checkout } from './Checkout';
import { find, type Shown } from './find';
import { DemoDoor } from './DemoDoor';
import { Footer } from './Footer';
import { Header } from './Header';
import { Home } from './Home';
import { Invoice } from './Invoice';
import { Listing } from './Listing';
import { Icon, Photo } from './media';
import { belongs, kindName, KINDS, NAV } from './names';
import { OrderPage, Orders } from './Orders';
import { Demo } from './Demo';
import { Page, PAGES } from './Pages';
import { ProductPage } from './ProductPage';
import { QuickView } from './QuickView';
import { go, useRoute } from './route';
import { loadOffer, loadProducts, onSale, openShop, productsLoaded, setCode, useShop, type Offer } from './store';

const TITLES: Record<string, string> = { cart: 'Your cart', checkout: 'Checkout', account: 'Your details', orders: 'Your orders', saved: 'Saved products', ...PAGES };
const placeName = (place: string) => (KINDS.some(({ kind }) => kind === place) ? kindName(place) : NAV.find(([, path]) => path && path === place)?.[0]) ?? 'All products';

/** The merchant's offer for this browser. It comes back after a reload, until it is used or it ends. */
function OfferBar({ offer, onClose }: { offer: Offer; onClose: () => void }) {
  const product = productById(offer.product);
  if (!product) return null;
  return (
    <aside className="offer" aria-label="Your offer">
      <Photo product={product} sizes="56px" />
      <p>{offer.text}</p>
      <a className="solid" href={`#/offer/${offer.code}/${product.id}`} onClick={onClose}>Use {offer.percent}% off</a>
      <button className="round" onClick={onClose} aria-label="Close the offer"><Icon name="close" /></button>
    </aside>
  );
}

export function App() {
  const route = useRoute();
  const { page, argument, extra, query } = route;
  const { saved, code, orders } = useShop();
  useEffect(openShop, []);
  useEffect(() => { loadProducts().catch(() => {}); }, [page]);

  const [offer, setOffer] = useState<Offer | null>(null);
  const [whatsapp, setWhatsapp] = useState<string | null>(null);
  const [closed, setClosed] = useState('');
  useEffect(() => {
    const read = () => { loadOffer().then((found) => { setOffer(found.offer); setWhatsapp(found.whatsapp); }).catch(() => {}); };
    read();
    const timer = setInterval(() => document.hidden || read(), 20_000);
    return () => clearInterval(timer);
  }, [page]);
  useEffect(() => { // A link from a message: it puts the code in and opens the product.
    if (page !== 'offer') return;
    setCode(argument.toUpperCase());
    location.replace(`#/p/${encodeURIComponent(extra)}`);
  }, [page, argument, extra]);

  const [open, setOpen] = useState(false);
  const [chat, setChat] = useState<string | null>(null);
  const [question, setQuestion] = useState('');
  const openChat = (id: string) => {
    setChat(id);
    setOpen(true);
  };
  const ask = (text = '') => {
    setChat(null);
    setOpen(true);
    setQuestion(text);
  };
  useEffect(() => { // The open panel listens for this.
    if (!question) return;
    dispatchEvent(new CustomEvent('ask-shopi', { detail: question }));
    setQuestion('');
  }, [question]);

  const product: Shown | undefined = productById(argument);
  const listKey = `${page} ${argument} ${query}`;
  const home = page === '' || page === 'offer';
  let title = TITLES[page];
  let content: ReactNode;
  if (home) content = <Home onAsk={ask} onChat={openChat} />;
  else if (page === 'c') {
    title = placeName(argument);
    content = <Listing key={listKey} title={title} query={query} products={title === 'All products' ? onSale() : onSale().filter((one) => belongs(one, argument))}><h1>Nothing here right now</h1><p>The shop has no products of this kind today.</p><a className="solid" href="#/c/all">See all products</a></Listing>;
  } else if (page === 'search') {
    title = `Results for “${argument}”`;
    content = (
      <Listing key={listKey} title={title} query={query} products={find(argument, onSale())}>
        <h1>We found nothing for “{argument}”</h1><p>Try one word, such as “shirt”, or ask our AI helper in your own words.</p>
        <div className="buttons"><button className="solid" onClick={() => ask(argument)}><Icon name="spark" /> Ask Shopi</button><a className="outline" href="#/c/all">See all products</a></div>
      </Listing>
    );
  } else if (page === 'saved') {
    content = <Listing key={listKey} title={title} query={query} products={onSale().filter(({ id }) => saved.includes(id))}><h1>Nothing saved yet</h1><p>Press the heart on a product to keep it here.</p><a className="solid" href="#/c/all">See all products</a></Listing>;
  } else if (page === 'p' && product && !product.hidden) {
    title = product.name;
    content = <ProductPage key={product.id} product={product} onAsk={ask} />;
  } else if (page === 'p' && !productsLoaded()) content = <p className="wait" role="status">Loading the product…</p>;
  else if (page === 'cart') content = <Cart />;
  else if (page === 'checkout') content = <Checkout step={argument} whatsapp={whatsapp} />;
  else if (page === 'account') content = <Account whatsapp={whatsapp} />;
  else if (page === 'orders') content = <Orders />;
  else if (page === 'order' || page === 'invoice') {
    title = page === 'order' ? `Order ${argument}` : `Invoice ${argument}`;
    content = page === 'order' ? <OrderPage key={argument} id={argument} whatsapp={whatsapp} onChat={openChat} onAsk={ask} /> : <Invoice id={argument} />;
  } else if (page === 'demo') {
    title = 'The demo';
    content = <Demo />;
  } else if (PAGES[page]) content = <Page page={page} whatsapp={whatsapp} onAsk={() => ask()} />;
  else {
    title = 'Page not found';
    content = <Empty title="We cannot find this page"><p>It may have moved, or the product is no longer sold.</p><a className="solid" href="#/">Go to the home page</a></Empty>;
  }
  useEffect(() => { document.title = home ? 'Shopi | Order today, pay when it arrives' : `${title} | Shopi`; }, [home, title]);

  return (
    <div className="shop">
      <button className="skip" onClick={() => document.querySelector('main')!.focus()}>Skip the menu</button>
      <Header route={route} />
      {offer && closed !== offer.code && code !== offer.code && <OfferBar offer={offer} onClose={() => setClosed(offer.code)} />}
      <main tabIndex={-1}>{content}</main>
      <Footer />
      <DemoDoor />
      <QuickView />
      <Added />
      <Assistant open={open} chat={chat} onToggle={() => setOpen(!open)} onShopping={() => setChat(null)} onProduct={(id) => go(`p/${id}`)} />
      <Call chat={orders.find(({ status, chat }) => status === 'failed' && chat)?.chat ?? null} />
    </div>
  );
}
