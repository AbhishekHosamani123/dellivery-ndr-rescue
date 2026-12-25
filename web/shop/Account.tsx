/** What this browser knows about its shopper. There is no login, so the page says so. */

import { useEffect, useState } from 'react';
import { say } from './Added';
import { Shelf } from './cards';
import { phoneText } from './details';
import { DetailsForm } from './DetailsForm';
import { Icon } from './media';
import { OrderList } from './Orders';
import { dropPlace, forgetDetails, forgetEverything, loadDetails, onSale, saveDetails, useShop } from './store';
import { Window } from './Window';
import './buying.css';

const told = (work: Promise<unknown>, text: string) => work.then(() => say(text), (problem: Error) => say(problem.message));

function DeleteWindow({ onClose }: { onClose: () => void }) {
  return (
    <Window title="Delete everything?" onClose={onClose}>
      <p>This browser forgets everything, and the shop deletes your details and your cart. It cannot be undone.</p>
      <p>Orders that you made stay in the shop's list, because parcels are sent with them. You will no longer see them here.</p>
      <div className="buttons"><button className="solid danger" onClick={() => { told(forgetEverything(), 'Everything is deleted'); onClose(); }}>Yes, delete everything</button><button className="outline" onClick={(event) => event.currentTarget.closest('dialog')!.close()}>Keep it</button></div>
    </Window>
  );
}

export function Account({ whatsapp }: { whatsapp: string | null }) {
  const { details, places, orders, saved } = useShop();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  useEffect(() => { loadDetails().catch(() => {}); }, []);
  const products = onSale();
  return (
    <>
      <div className="page-title"><h1>{details ? `Hello, ${details.name.split(' ')[0]}` : 'Your details'}</h1><p><Icon name="lock" /> No password needed. All this belongs to this browser. On another phone or computer you start new.</p></div>
      <div className="checkout">
        <div>
          <section className="panel">
            <h2>{details ? 'Name and address' : 'Add your details once'}</h2>
            {details && !editing ? (
              <>
                <dl className="own-details">
                  {[['Name', details.name], ['Mobile', phoneText(details.phone)], ['Email', details.email ?? 'None'], ['Address', `${details.address}, ${details.city} ${details.pincode}`]].map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
                </dl>
                <div className="buttons"><button className="outline" onClick={() => setEditing(true)}>Change</button><button className="plain" onClick={() => told(forgetDetails(), 'Your details are deleted')}>Delete my details</button></div>
              </>
            ) : <DetailsForm key={String(!details)} button="Save" whatsapp={whatsapp} onSaved={() => { setEditing(false); say('Saved'); }} />}
          </section>
          <section className="panel">
            <h2>Your orders</h2>
            {orders.length ? <><OrderList most={3} />{orders.length > 3 && <a className="plain" href="#/orders">All {orders.length} orders</a>}</> : <p className="note">No orders yet. <a href="#/c/all">Start shopping</a></p>}
          </section>
        </div>
        <div>
          {details && !editing && (
            <section className="panel">
              <h2>Offers by email</h2>
              <label className="tick-box"><input type="checkbox" checked={details.offers} disabled={!details.email} onChange={() => { const { confirmed, ...own } = details; told(saveDetails({ ...own, offers: !own.offers }), own.offers ? 'You get no more offers' : confirmed ? 'You get our offers now' : 'Please open the link in our email first'); }} />
                <span>Email me offers<small>{!details.email ? 'Add your email address first.' : details.offers && !details.confirmed ? 'Please open the link in our first email. Offers start after that.' : 'Change this at any time.'}</small></span></label>
            </section>
          )}
          {places.length > 0 && (
            <section className="panel">
              <h2>Saved addresses</h2>
              <ul className="places">{places.map((place) => <li key={place.address + place.pincode}><Icon name="pin" /><p>{place.address}<br />{place.city} {place.pincode}</p><button className="plain" onClick={() => dropPlace(place)} aria-label={`Remove ${place.address}`}>Remove</button></li>)}</ul>
              <p className="note">We keep your last two. You can choose one at checkout.</p>
            </section>
          )}
          <section className="panel">
            <h2>Your data</h2>
            <p className="note">You can delete all of it here, without asking anyone. <a href="#/privacy">What we store</a></p>
            <button className="outline danger" onClick={() => setDeleting(true)}><Icon name="bin" /> Delete everything</button>
          </section>
        </div>
      </div>
      <Shelf title="Saved products" link="#/saved" products={products.filter(({ id }) => saved.includes(id))} />
      {deleting && <DeleteWindow onClose={() => setDeleting(false)} />}
    </>
  );
}
