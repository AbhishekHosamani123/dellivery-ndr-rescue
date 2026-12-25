/** Short pages to read. Each sentence is true for this demo. */

import type { ReactNode } from 'react';
import { RETURN_DAYS } from '../../src/returns';
import { Icon } from './media';
import { useSlider } from './motion';
import { FREE_FROM, LANGUAGES, REPO, rupees } from './names';
import './buying.css';

const languages = LANGUAGES.map(([, name]) => name).join(', ');

function About({ onAsk }: { onAsk: () => void }) {
  return (
    <>
      <p className="lead">Shopi is a demo shop. It shows how a small online shop in India can sell, and what an AI agent can do when a cash on delivery parcel does not arrive.</p>
      <h2>Is this a real shop?</h2>
      <p>No. You can order everything, but nothing is sold, nothing is sent and no money moves. The products, prices and stock work like in a real shop, so that you can try all of it.</p>
      <h2>What is special here?</h2>
      <p>In India many parcels are paid in cash at the door, and many fail because nobody is at home, the address is not complete or there is no cash. Here an AI agent writes to the shopper in {languages}, agrees a fix and tells the courier. You can let a delivery fail on every order page.</p>
      <h2>Who made it?</h2>
      <p>It was made for India AI Open 2026. <a href={REPO}>The source code</a> is open, and the <a href="/console">merchant dashboard</a> shows the same shop from the other side.</p>
      <div className="buttons"><a className="solid" href="#/c/all">See the products</a><button className="outline" onClick={onAsk}><Icon name="spark" /> Ask Shopi</button></div>
    </>
  );
}

function Delivery() {
  return (
    <>
      <p className="lead">This is a demo, so no parcel is really sent. These are the rules that the shop works with.</p>
      <h2>Delivery</h2>
      <ul>
        <li>Delivery is free from {rupees(FREE_FROM)}. Below that it costs ₹99. Paying in cash adds ₹15 for handling it, and paying online adds nothing.</li>
        <li>In Mumbai it takes about 1 to 3 days, in other big cities 2 to 5, in other places 4 to 7, and 6 to 10 days to far regions. These are estimates, and there is no delivery on Sundays.</li>
        <li>You pay in cash when it arrives, or online while you order. In some cities you can only pay online. Paying online is in test mode, so no money moves.</li>
      </ul>
      <h2>If nobody is at home</h2>
      <p>Our AI agent writes to you in chat. You can choose another day, correct the address or say why you do not want it. A person takes over when the agent cannot help.</p>
      <h2>Cancel an order</h2>
      <p>Open the order and press “Cancel this order”. This works until the shop has packed it.</p>
      <h2>Send something back</h2>
      <p>You have {RETURN_DAYS} days after the delivery. Open the order, press “Send something back” and choose a reason. The shop then arranges it with you.</p>
      <div className="buttons"><a className="solid" href="#/orders">Go to your orders</a></div>
    </>
  );
}

function Privacy() {
  return (
    <>
      <p className="lead">Please use the demo address when you only want to try the shop. If you type your own details, this is what happens with them.</p>
      <h2>What we store</h2>
      <ul>
        <li><b>In this browser:</b> your cart, saved products, last searches, orders, details and up to two addresses.</li>
        <li><b>In the shop:</b> the name, mobile number, email and address that you give, your orders, the products that you open, and what you search for. They are joined by a random number that your browser makes. There are no trackers and no advertising companies.</li>
      </ul>
      <h2>What it is used for</h2>
      <p>To send your order, to tell you about it, and to help you if you stop halfway. Offers go only to people who ticked the box and confirmed their address.</p>
      <h2>Who can see it</h2>
      <p>The team of this shop. When you write to one of our AI agents, an AI service reads your message to answer it, so please do not write anything private there. When you let a delivery fail, the test delivery system gets your name and what you ordered.</p>
      <h2>How long, and how to delete it</h2>
      <p>We keep it until you delete it. Under <a href="#/account">Your details</a> you can delete your details, or everything, with one button. Orders stay in the shop's list, with the address they were sent to. What you opened and searched stays too, but without your name.</p>
      <div className="buttons"><a className="solid" href="#/account">Your details</a></div>
    </>
  );
}

function Contact({ whatsapp, onAsk }: { whatsapp: string | null; onAsk: () => void }) {
  return (
    <>
      <p className="lead">The quickest way is the chat. Shopi knows the products, your cart and your orders.</p>
      <ul className="ways-to-ask">
        <li><Icon name="spark" /><p><b>Ask Shopi</b>Our AI helper answers at any time, also about your order.</p><button className="solid" onClick={onAsk}>Open the chat</button></li>
        {whatsapp && <li><Icon name="chat" /><p><b>WhatsApp</b>Write to the shop. You get an answer in the same chat.</p><a className="outline" href={`https://wa.me/${whatsapp}`} target="_blank" rel="noopener">Open WhatsApp</a></li>}
        <li><Icon name="box" /><p><b>About an order</b>Cancel it, send something back or see where it is.</p><a className="outline" href="#/orders">Your orders</a></li>
      </ul>
      <p className="note">This is a demo shop, so there is no phone line and no office. <a href="#/about">About this shop</a></p>
    </>
  );
}

export const PAGES: Record<string, string> = { about: 'About this shop', delivery: 'Delivery and returns', privacy: 'Privacy', contact: 'Contact' };

export function Page({ page, whatsapp, onAsk }: { page: string; whatsapp: string | null; onAsk: () => void }) {
  const texts: Record<string, ReactNode> = { about: <About onAsk={onAsk} />, delivery: <Delivery />, privacy: <Privacy />, contact: <Contact whatsapp={whatsapp} onAsk={onAsk} /> };
  const nav = useSlider<HTMLElement>(page);
  return (
    <div className="reading">
      <nav aria-label="Help" ref={nav}>{Object.entries(PAGES).map(([name, title]) => <a key={name} href={`#/${name}`} aria-current={name === page ? 'page' : undefined}>{title}</a>)}</nav>
      <article><h1>{PAGES[page]}</h1>{texts[page]}</article>
    </div>
  );
}
