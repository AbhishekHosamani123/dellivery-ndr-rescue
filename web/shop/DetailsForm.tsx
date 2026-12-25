/** Name, contact and address. The checkout and "Your details" use the same form. */

import { useRef, useState, type FormEvent } from 'react';
import { cityOf } from '../../src/places';
import { DEMO, NOTHING, problemWith, typedFrom, type Field, type Typed } from './details';
import { Icon } from './media';
import { saveDetails, setNews, useShop } from './store';

const FIELDS: { field: Field; label: string; auto: string; mode?: 'tel' | 'email' | 'numeric'; most: number; hint?: string }[] = [
  { field: 'name', label: 'Full name', auto: 'name', most: 60 },
  { field: 'phone', label: 'Mobile number', auto: 'tel', mode: 'tel', most: 17, hint: 'The courier calls this number.' },
  { field: 'email', label: 'Email (you can leave this out)', auto: 'email', mode: 'email', most: 100, hint: 'For news about your order.' },
  { field: 'pincode', label: 'Pincode', auto: 'postal-code', mode: 'numeric', most: 6 },
  { field: 'city', label: 'City', auto: 'address-level2', most: 40 },
  { field: 'address', label: 'House number, street and area', auto: 'street-address', most: 200 },
];

/** `whatsapp` is the shop's own number, or null when it has none yet. */
export function DetailsForm({ button, whatsapp, onSaved }: { button: string; whatsapp: string | null; onSaved: () => void }) {
  const { details, places, news } = useShop();
  const [typed, setTyped] = useState<Typed>(details ? typedFrom(details) : NOTHING);
  const [offers, setOffers] = useState(details?.offers ?? false);
  const [problems, setProblems] = useState<Partial<Typed>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  function type(field: Field, value: string) {
    const city = field === 'pincode' ? cityOf(value.length === 6 ? value : '') : '';
    setTyped({ ...typed, [field]: value, ...(city && { city }) });
    setProblems({ ...problems, [field]: '', ...(city && { city: '' }) });
  }
  /** Takes the demo address, or one that was used before. */
  function fill(part: Partial<Typed>) {
    setTyped({ ...typed, ...part });
    setProblems({});
    form.current!.querySelector<HTMLButtonElement>('button.solid')!.focus();
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    const found = Object.fromEntries(FIELDS.map(({ field }) => [field, problemWith(field, typed[field], offers)])) as Typed;
    setProblems(found);
    const first = FIELDS.find(({ field }) => found[field]);
    if (first) return form.current!.querySelector<HTMLElement>(`[name="${first.field}"]`)!.focus();
    setBusy(true);
    setError('');
    try {
      await saveDetails({ ...typed, offers });
      onSaved();
    } catch (problem) {
      setError((problem as Error).message);
    }
    setBusy(false);
  }
  return (
    <form className="details" ref={form} onSubmit={submit} noValidate>
      <div className="demo-address"><p><b>Only trying the shop?</b>Then please do not type your own details.</p><button type="button" className="outline" onClick={() => fill(DEMO)}>Use a demo address</button></div>
      {FIELDS.map(({ field, label, auto, mode, most, hint }) => {
        const problem = problems[field];
        const about = problem || hint;
        return (
          <label key={field} className={`field ${field}`}>{label}
            <input name={field} type={mode === 'numeric' || !mode ? 'text' : mode} inputMode={mode} autoComplete={auto} maxLength={most} value={typed[field]}
              aria-invalid={!!problem} aria-describedby={about ? `about-${field}` : undefined}
              onChange={(event) => type(field, event.target.value)} onBlur={() => { if (typed[field].trim()) setProblems({ ...problems, [field]: problemWith(field, typed[field], offers) }); }} />
            {about && <small id={`about-${field}`} className={problem ? 'problem' : ''}>{about}</small>}
          </label>
        );
      })}
      {places.length > 1 && (
        <div className="old-places">
          <span>Used before</span>
          {places.map((place) => <button type="button" key={place.address + place.pincode} onClick={() => fill(place)}><Icon name="pin" /> {place.address}, {place.city} {place.pincode}</button>)}
        </div>
      )}
      <label className="tick-box"><input type="checkbox" checked={offers} onChange={(event) => { setOffers(event.target.checked); setProblems({ ...problems, email: '' }); }} />
        <span>Email me offers<small>Only after you confirm your address in our first email. You can stop at any time.</small></span></label>
      <label className="tick-box"><input type="checkbox" checked={news && !!whatsapp} disabled={!whatsapp} onChange={(event) => setNews(event.target.checked)} />
        <span>Send news about my orders on WhatsApp<small>{whatsapp ? 'After you order, we open WhatsApp with a ready message. You send it yourself.' : 'Not possible right now. The shop has no WhatsApp number yet.'}</small></span></label>
      <p className="note">We use these details to send your order, to tell you about it, and to help if you stop halfway. Nothing else. <a href="#/privacy">What we store</a></p>
      <button className="solid" disabled={busy}>{busy ? 'Saving…' : button}</button>
      {error && <p className="problem" role="alert">{error}</p>}
    </form>
  );
}
