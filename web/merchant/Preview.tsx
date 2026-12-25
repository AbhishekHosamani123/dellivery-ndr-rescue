/** How an offer looks in the shop, on WhatsApp and in an email: the real words around the real product. */

import { useState } from 'react';
import { emailWords, whatsappText } from '../../src/messages';
import type { Channel } from '../../src/offers';
import { CHANNELS } from './offers';
import { rupees, Tabs } from './ui';

export interface Offer { text: string; percent: number; code: string; until: string; product: { id: string; name: string; price: number; cost: number } }

const Shop = ({ text, percent, product }: Offer) => (
  <div className="look-browser">
    <div className="look-address"><i /><i /><i /><span>{location.host}</span></div>
    <div className="look-offer"><img src={`/photos/${product.id}-400.webp`} alt="" /><p>{text}</p><span>Use {percent}% off</span></div>
    <div className="look-shelf" aria-hidden="true"><i /><i /><i /></div>
  </div>
);

function WhatsApp({ text, code, product }: Offer) {
  const link = `${location.origin}/o/${code}`;
  const [before, after] = whatsappText(text, link).split(link);
  return (
    <div className="look-chat">
      <header><span>S</span><b>Shopi</b></header>
      <div className="look-bubble"><img src={`/photos/${product.id}-800.webp`} alt="" /><p>{before}<u>{link}</u>{after}</p><small>11:24</small></div>
    </div>
  );
}

function Email({ text, percent, code, until, product }: Offer) {
  const [phone, setPhone] = useState(false);
  const { subject, button } = emailWords(text, product.name, percent);
  return (
    <>
      <Tabs label="Screen" chosen={phone ? 'phone' : 'computer'} onChoose={(screen) => setPhone(screen === 'phone')} options={[['computer', 'Computer'], ['phone', 'Phone']]} />
      <div className={`look-mail ${phone ? 'on-phone' : ''}`}>
        <p className="look-subject"><small>Subject</small><b>{subject}</b></p>
        <div className="look-letter">
          <b className="look-logo">Shopi</b>
          <h4>{subject}</h4>
          <p>{text}</p>
          <div className="look-product"><img src={`/photos/${product.id}-400.webp`} alt="" /><div><b>{product.name}</b><b>{rupees(product.price)}</b><p>{percent}% off with your code<b>{code}</b>Until {until}</p></div></div>
          <span className="look-button">{button}</span>
          <small>You get this because you asked us for offers. <u>Stop these offers</u></small>
        </div>
      </div>
    </>
  );
}

const LOOKS = { shop: Shop, whatsapp: WhatsApp, email: Email };

export function Preview({ first = 'shop', ...offer }: Offer & { first?: Channel }) {
  const [channel, setChannel] = useState<Channel>(first);
  const Look = LOOKS[channel];
  return (
    <div className="look">
      <Tabs label="Where they see it" chosen={channel} onChoose={(id) => setChannel(id as Channel)} options={CHANNELS.map(([id, , name]) => [id, name])} />
      <Look key={channel} {...offer} />
    </div>
  );
}
