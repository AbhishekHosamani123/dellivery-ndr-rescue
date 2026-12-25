/** The form for a new product and for changes, with a live preview of its card in the shop. */

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { PRODUCTS, setProducts, type Kind, type Product } from '../../src/catalogue';
import { MOST, readProduct } from '../../src/product-input';
import { leftOf, WANTED } from '../../src/product-rules';
import { api } from './api';
import { Field, Note } from './kit';
import { KIND } from './Overview';
import { openPhoto, packPhoto, photoOf, renewPhotos, type Shot } from './photos';
import { Drawer, Icon, rupees, toast } from './ui';

const EMPTY = { name: '', kind: 'shirt', gender: 'all', price: '', was: '', cost: '', stock: '', about: '', colour: '', material: '' };
type Typed = typeof EMPTY;
export interface Editable { product: Product & { cost: number; stock: number }; ownPhotos: number[] }

const toNumber = (text: string) => (text.trim() ? Number(text) : undefined);
const between = (value: number) => Math.min(100, Math.max(0, value));

/** One photo in a square frame. Drag it, or use the arrow keys, to choose its middle. */
function Frame({ shot, first, onChange, onFirst, onRemove }: { shot: Shot; first: boolean; onChange: (x: number, y: number) => void; onFirst: () => void; onRemove: () => void }) {
  const last = useRef({ x: 0, y: 0 });
  const { picture, x, y } = shot;
  const drag = (event: PointerEvent<HTMLDivElement>) => {
    if (!picture || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const size = event.currentTarget.clientWidth;
    const scale = size / Math.min(picture.width, picture.height);
    const move = (by: number, side: number) => (side * scale - size > 1 ? (by / (side * scale - size)) * 100 : 0);
    onChange(between(x - move(event.clientX - last.current.x, picture.width)), between(y - move(event.clientY - last.current.y, picture.height)));
    last.current = { x: event.clientX, y: event.clientY };
  };
  const press = (event: KeyboardEvent) => {
    const step = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] }[event.key];
    if (!picture || !step) return;
    event.preventDefault();
    onChange(between(x + step[0]), between(y + step[1]));
  };
  return (
    <div className="pr-frame">
      <div className={picture ? 'moves' : ''} tabIndex={picture ? 0 : undefined} role="group" aria-label={picture ? 'New photo. Use the arrow keys to choose its middle.' : 'Saved photo'} onKeyDown={press} onPointerMove={drag}
        onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); last.current = { x: event.clientX, y: event.clientY }; }}>
        <img src={shot.url} alt="" draggable={false} style={{ objectPosition: `${x}% ${y}%` }} />
      </div>
      {first ? <span>Main photo</span> : <button type="button" onClick={onFirst}>Make main</button>}
      <button type="button" className="pr-remove" onClick={onRemove} aria-label="Remove this photo"><Icon name="close" /></button>
    </div>
  );
}

/** The same card that the shop shows. */
function ShopCard({ typed, children }: { typed: Typed; children: ReactNode }) {
  const [price, was] = [Number(typed.price) || 0, Number(typed.was) || 0];
  return (
    <div className="pr-card">
      <div className="pr-card-photo">{children}</div>
      <span>{KIND[typed.kind as Kind]}</span>
      <p>{typed.name || 'Name of the product'}</p>
      <div><b>{rupees(price)}</b>{was > price && <><s>{rupees(was)}</s><em>{Math.round((1 - price / was) * 100)}% off</em></>}</div>
      <i>Add to cart</i>
    </div>
  );
}

/** Without `edit` it makes a new product. */
export default function ProductForm({ edit, onClose, onSaved }: { edit?: Editable; onClose: () => void; onSaved: (id: string) => void }) {
  const [typed, setTyped] = useState<Typed>(() => (edit ? { ...EMPTY, ...Object.fromEntries(Object.keys(EMPTY).map((key) => [key, String(edit.product[key as keyof Typed] ?? '')])) } : EMPTY));
  const files = edit ? edit.product.photos - edit.ownPhotos.length : 0; // Photos that came with the shop stay first.
  const [shots, setShots] = useState<Shot[]>(() => (edit?.ownPhotos ?? []).map((view) => ({ key: String(view), url: photoOf(edit!.product.id, view, 800), view, x: 50, y: 50 })));
  const [touched, setTouched] = useState(false);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const product = readProduct({ ...typed, price: toNumber(typed.price), was: toNumber(typed.was), cost: toNumber(typed.cost), stock: toNumber(typed.stock) });
  const room = MOST.photos - files - shots.length;
  const change = (next: Partial<Typed>) => { setTouched(true); setTyped((old) => ({ ...old, ...next })); };
  const input = (key: keyof Typed) => ({ value: typed[key], onChange: (event: { target: { value: string } }) => change({ [key]: event.target.value }) });
  const close = () => { if (!touched || confirm('Close without saving what you typed?')) onClose(); };

  async function add(list: Iterable<File> | null) {
    setTouched(true);
    for (const file of [...(list ?? [])].slice(0, room)) {
      try {
        const shot = await openPhoto(file);
        setShots((old) => [...old, shot]);
      } catch (wrong) {
        toast((wrong as Error).message, true);
      }
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (typeof product === 'string') return setProblem(product);
    setProblem('');
    setBusy(true);
    try {
      const sent = { ...product, photos: await Promise.all(shots.map(packPhoto)) };
      let id = edit?.product.id;
      if (id) {
        await api(`ops/products/${id}/details`, 'PUT', sent);
        await renewPhotos(id, files + shots.length);
      } else id = (await api<{ id: string }>('ops/products', 'POST', sent)).id;
      setProducts(await api('ops/products'));
      toast(edit ? 'Saved. The shop shows it now.' : shots.length ? 'Added. Shoppers can buy it now.' : 'Added, but still off sale. It needs a photo.');
      onSaved(id);
    } catch (wrong) {
      setProblem((wrong as Error).message);
      setBusy(false);
    }
  }

  useEffect(() => { if (problem && typeof product !== 'string') setProblem(''); }, [problem, product]);
  const money = typeof product === 'string' ? null : leftOf(product);
  const main = files ? <img src={photoOf(edit!.product.id)} alt="" /> : shots[0] && <img src={shots[0].url} alt="" style={{ objectPosition: `${shots[0].x}% ${shots[0].y}%` }} />;
  return (
    <Drawer title={edit ? `Change ${edit.product.name}` : 'Add a product'} onClose={close}>
      <form className="pr-form" onSubmit={save}>
        <div className="pr-fields">
          <fieldset>
            <legend>Photos</legend>
            <div className={`pr-frames ${over ? 'is-over' : ''}`} onDragOver={(event) => { event.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
              onDrop={(event) => { event.preventDefault(); setOver(false); add(event.dataTransfer.files); }}>
              {Array.from({ length: files }, (_, index) => <div className="pr-frame" key={index}><div><img src={photoOf(edit!.product.id, index + 1, 800)} alt="" /></div><span>{index ? 'From the shop' : 'Main photo'}</span></div>)}
              {shots.map((shot, index) => (
                <Frame key={shot.key} shot={shot} first={!files && !index} onRemove={() => { setTouched(true); setShots(shots.filter((one) => one !== shot)); }}
                  onFirst={() => { setTouched(true); setShots([shot, ...shots.filter((one) => one !== shot)]); }}
                  onChange={(x, y) => setShots(shots.map((one) => (one === shot ? { ...one, x, y } : one)))} />
              ))}
              {room > 0 && <label className="pr-add"><input type="file" accept="image/*" multiple onChange={(event) => { add(event.target.files); event.target.value = ''; }} /><Icon name="plus" /><b>Add photos</b><small>{room} more</small></label>}
            </div>
            <small>Drag a new photo inside its frame to choose the middle. We make every photo small, so your shop stays quick.</small>
          </fieldset>
          <fieldset>
            <legend>What is it</legend>
            <Field label="Name"><input {...input('name')} maxLength={MOST.name} placeholder="Block Print Kurta" /></Field>
            <div className="pr-pair">
              <Field label="Kind"><select {...input('kind')}>{[...new Set(PRODUCTS.map(({ kind }) => kind))].map((kind) => <option key={kind} value={kind}>{KIND[kind]}</option>)}</select></Field>
              <Field label="For whom"><select {...input('gender')}><option value="all">Everyone</option><option value="men">Men</option><option value="women">Women</option></select></Field>
            </div>
            <Field label="Text" hint={`Say what it is, how it feels and what it goes with. ${typed.about.length} of ${MOST.about} letters.`}><textarea {...input('about')} maxLength={MOST.about} rows={3} /></Field>
            <div className="pr-pair">
              <Field label="Colour"><input {...input('colour')} maxLength={MOST.colour} placeholder="Indigo" /></Field>
              <Field label="Material"><input {...input('material')} maxLength={MOST.material} placeholder="Cotton" /></Field>
            </div>
          </fieldset>
          <fieldset>
            <legend>Price{!edit && ' and stock'}</legend>
            <div className="pr-pair">
              <Field label="Price in ₹"><input {...input('price')} inputMode="numeric" placeholder="899" /></Field>
              <Field label="Old price in ₹" hint="Only if it cost more before."><input {...input('was')} inputMode="numeric" /></Field>
              <Field label="Your cost in ₹" hint="Shoppers never see it."><input {...input('cost')} inputMode="numeric" placeholder="420" /></Field>
              {!edit && <Field label="Pieces in stock"><input {...input('stock')} inputMode="numeric" placeholder="10" /></Field>}
            </div>
            {money && <Note tone={money.rupees <= 0 ? 'bad' : money.thin ? 'warn' : 'good'} icon="money">{money.rupees <= 0 ? `You lose ${rupees(-money.rupees)} on each sale.` : `You keep ${rupees(money.rupees)} of each sale, or ${money.percent}%.${money.thin ? ' That is little. A return costs you about ₹175.' : ''}`}</Note>}
          </fieldset>
        </div>
        <aside className="pr-preview">
          <h3>In your shop</h3>
          <ShopCard typed={typed}>{main ?? <Icon name="products" />}</ShopCard>
          <h3>A good page has</h3>
          <ul>{WANTED.map(([name, has]) => {
            const done = has({ ...typed, photos: files + shots.length });
            return <li key={name} className={done ? 'done' : ''}><Icon name={done ? 'check' : 'plus'} /><span>{name}<span className="hidden-text">{done ? ', done' : ', missing'}</span></span></li>;
          })}</ul>
        </aside>
        <footer>
          {problem && <p className="problem" role="alert"><Icon name="alert" />{problem}</p>}
          <button type="button" className="plain" onClick={close}>Cancel</button>
          <button className="main" disabled={busy}>{busy ? 'Saving' : edit ? 'Save changes' : shots.length ? 'Add and put on sale' : 'Add without a photo'}</button>
        </footer>
      </form>
    </Drawer>
  );
}
