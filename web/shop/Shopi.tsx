/** The conversation with Shopi: its words, product cards, a comparison table, and what it did in the cart. */

import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { MAX_QTY, percentOff, productById, sizesOf, type CartLine, type Product } from '../../src/catalogue';
import { PHRASES, rupees, type Phrases } from '../../src/sentences';
import type { Answer, Card, Table } from '../../src/talk';
import type { Language } from '../../src/understand';
import { askShopi, keepTalk, loadTalk, shownIn, type Exchange, type Step } from './conversation';
import { Icon, Photo } from './media';
import { flyToCart } from './motion';
import { Head, linkTo, onPhone, Sign } from './panel';
import { addToCart, clearCart, onSale, setCode, setQty, useShop } from './store';
import { canListen, listen } from '../speech';

const MAX_MESSAGE = 500;
/** After an Add button was pressed, Undo stays this long. */
const UNDO_MS = 6000;
/** So long the shopper can read the answer before the sheet on a phone makes room for the page. */
const READ_MS = 1600;
/** Words appear one after the other, but a long answer does not take longer than this. */
const WORD_MS = 32;
const ALL_WORDS_MS = 1100;

/** The size goes to the cart as soon as cart lines keep one. */
const put: (id: string, size?: string) => boolean = addToCart;
const setLine: (id: string, qty: number, size?: string) => void = setQty;
const held = (cart: CartLine[], id: string, size?: string) => cart.find((line) => line.id === id && (line.size ?? size) === size)?.qty ?? 0;

const openPage = () => location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent).join('/');
const productOn = (page: string) => (page.startsWith('p/') ? productById(page.slice(2)) : undefined);

/** The first words fit the page that is open. */
function welcome(page: string): [title: string, text: string] {
  const product = productOn(page);
  if (product) return [sizesOf(product).length ? 'Want to know if this fits you?' : 'Not sure about this one?', `Ask me ${sizesOf(product).length ? 'about your size, ' : ''}what people say, or what goes with the ${product.name}.`];
  if (/^(?:c|search)\//.test(page)) return ['Which one is right for you?', 'Tell me who it is for, and your budget. I compare them for you.'];
  if (page === 'checkout') return ['A question before you order?', 'I can look for a coupon, or tell you what delivery costs.'];
  if (page.startsWith('order')) return ['Waiting for something?', 'I can tell you where your order is.'];
  return ['What are you looking for?', 'Say it in your own words, in English, Hinglish, Hindi or Tamil.'];
}

/** Four different kinds of things greet the shopper on pages without a product. */
const GREETERS = ['green-dress', 'denim-jacket', 'navy-shoe', 'white-watch'];
const askAbout = (product: Product, { next }: Phrases) => [sizesOf(product).length ? next.size : next.add, next.reviews, next.goes, next.similar];
function suggestions(page: string, say: Phrases): string[] {
  const { next } = say;
  const product = productOn(page);
  if (product) return askAbout(product, say);
  if (/^(?:c|search)\//.test(page)) return [next.best, next.under(1000), next.wedding, next.coupon];
  if (page === 'checkout') return [next.coupon, next.delivery, next.cart];
  if (page.startsWith('order')) return [next.order, next.delivery, next.coupon];
  return [next.shirts, next.wedding, next.coupon, next.order];
}

/** The words appear one after the other. Screen readers get the whole text at once. */
function Words({ text, fresh }: { text: string; fresh: boolean }) {
  const words = text.split(' ');
  const pace = Math.min(WORD_MS, ALL_WORDS_MS / words.length);
  return <p className={`sa-says ${fresh ? 'is-fresh' : ''}`}>{words.map((word, index) => <span key={index} style={{ '--wait': `${Math.round(index * pace)}ms` } as CSSProperties}>{word} </span>)}</p>;
}

function Thinking({ step: { text, ids = [] } }: { step: Step }) {
  return (
    <div className="sa-thinking" role="status">
      <Icon name="spark" />
      <span className="sa-shine">{text || 'Shopi'}…</span>
      <span className="sa-looks" key={text}>{ids.slice(0, 5).map((id) => productById(id)).map((product, index) => product && <i key={product.id} style={{ '--wait': `${index * 90}ms` } as CSSProperties}><Photo product={product} sizes="30px" eager /></i>)}</span>
    </div>
  );
}

function Item({ card, place, say, pick, waiting, onView, onAsk, onAdd, onUndo }: {
  card: Card; place: number; say: Phrases; pick: boolean; waiting: Answer['waiting'];
  onView: (product: Product) => void; onAsk: (product: Product) => void; onAdd: (product: Product, size: string | undefined, card: Element | null) => boolean; onUndo: (product: Product, size?: string) => void;
}) {
  const { panel } = say;
  const box = useRef<HTMLLIElement>(null);
  const asked = waiting?.do === 'add' && waiting.id === card.id;
  const [state, setState] = useState<'open' | 'size' | 'added' | 'full'>(asked ? 'size' : 'open');
  const [size, setSize] = useState<string>();
  useEffect(() => {
    if (state !== 'added' && state !== 'full') return;
    const timer = setTimeout(() => setState('open'), UNDO_MS);
    return () => clearTimeout(timer);
  }, [state]);

  const product = productById(card.id);
  if (!product) return null;
  const sizes = sizesOf(product);
  const add = (one?: string) => {
    setSize(one);
    setState(onAdd(product, one, box.current) ? 'added' : 'full');
  };
  return (
    <li className="sa-item" ref={box} style={{ '--place': place } as CSSProperties}>
      <button className="sa-photo" onClick={() => onView(product)} aria-label={`${panel.view}: ${product.name}`}><Photo product={product} sizes="96px" eager /></button>
      <div className="sa-facts">
        {pick && <em className="sa-pick">{panel.pick}</em>}
        <b>{product.name}</b>
        <p className="sa-price"><strong>{rupees(product.price)}</strong>{percentOff(product) > 0 && <><s>{rupees(product.was)}</s><span>−{percentOff(product)}%</span></>}{!!card.reviews && <span className="sa-stars">★ {card.stars} <small>({card.reviews})</small></span>}</p>
        {card.why && <p className="sa-why"><Icon name="spark" />{card.why}</p>}
        <div className="sa-do" key={state}>
          {state === 'size' && <>
            <span>{panel.size}</span>
            {sizes.map((one) => <button key={one} className={`sa-size ${one === waiting?.size ? 'is-mine' : ''}`} onClick={() => add(one)}>{one}</button>)}
          </>}
          {state === 'added' && <><span className="sa-done" role="status"><Icon name="check" />{panel.added}{size && ` (${size})`}</span><button onClick={() => { onUndo(product, size); setState('open'); }}>{panel.undo}</button></>}
          {state === 'full' && <span role="status">{say.most(product.name, Math.min(MAX_QTY, product.stock ?? MAX_QTY))}</span>}
          {state === 'open' && <>
            <button className="sa-add" disabled={product.stock === 0} onClick={() => (sizes.length ? setState('size') : add())}>{product.stock === 0 ? panel.soldOut : panel.add}</button>
            <button onClick={() => onView(product)}>{panel.view}</button>
            <button onClick={() => onAsk(product)}>{panel.ask}</button>
          </>}
        </div>
      </div>
    </li>
  );
}

function Compared({ table: { ids, rows }, say, onView }: { table: Table; say: Phrases; onView: (product: Product) => void }) {
  return (
    <div className="sa-table">
      <table>
        <thead><tr><td />{ids.map((id) => productById(id)).map((product) => product && <th key={product.id} scope="col"><button onClick={() => onView(product)}><Photo product={product} sizes="110px" eager />{product.name}</button></th>)}</tr></thead>
        <tbody>
          {rows.map(({ label, cells, best }) => (
            <tr key={label}><th scope="row">{label}</th>{cells.map((cell, index) => <td key={index} className={index === best ? 'is-best' : ''}>{index === best && <Icon name="check" />}{cell}{index === best && <span className="sa-hidden"> ({say.panel.best})</span>}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Microphone({ tongue, onWords, onSaid, onProblem }: { tongue: Language; onWords: (text: string) => void; onSaid: () => void; onProblem: (text: string) => void }) {
  const [stop, setStop] = useState<(() => void) | null>(null);
  async function start() {
    onProblem('');
    const { heard, stop: end } = listen(tongue, onWords);
    setStop(() => end);
    try {
      if (await heard) onSaid();
      else onProblem('I heard nothing. Please try again.');
    } catch (error) {
      onProblem((error as Error).message === 'not-allowed' ? 'The microphone is blocked. Allow it in your browser, then try again.' : 'Voice does not work right now. Please type your question.');
    }
    setStop(null);
  }
  return <button type="button" className={`sa-mic ${stop ? 'is-on' : ''}`} onClick={stop ?? start} aria-pressed={!!stop} aria-label={stop ? 'Stop listening' : 'Speak your question'}><Sign name="mic" /></button>;
}

export function Shopi({ open, hidden, onClose, onProduct }: { open: boolean; hidden: boolean; onClose: () => void; onProduct: (id: string) => void }) {
  const { cart, who } = useShop();
  const [talk, setTalk] = useState(loadTalk);
  const [step, setStep] = useState<Step | null>(null);
  const [text, setText] = useState('');
  const [problem, setProblem] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const known = useRef(talk.length); // These were here before, so their words do not appear one by one again.
  const now = useRef(cart); // An answer can arrive after the cart has changed.
  now.current = cart;

  const page = openPage();
  const last = talk.at(-1);
  const answer = last?.answer;
  const moved = last?.page !== page;
  const language = answer?.language ?? 'en';
  const say = PHRASES[language];
  /** What "this" means now. The server has the same rule. */
  const [opened, told] = [productOn(page), productById(answer?.about ?? '')];
  const about = moved ? opened ?? told : told ?? opened;
  const next = answer && !moved ? answer.next : suggestions(page, say);

  useEffect(() => keepTalk(talk), [talk]);
  useEffect(() => {
    if (open && !hidden && !onPhone()) input.current?.focus({ preventScroll: true });
  }, [open, hidden]);
  useEffect(() => { // A new question goes to the top, so that its answer opens below it.
    const turn = box.current?.querySelector<HTMLElement>('.sa-turn:last-of-type');
    if (turn) box.current!.scrollTo({ top: turn.offsetTop - 14, behavior: talk.length > known.current ? 'smooth' : 'instant' });
  }, [talk.length, open]);

  const change = (index: number, patch: Partial<Exchange>) => setTalk((all) => all.map((one, i) => (i === index ? { ...one, ...patch } : one)));
  /** The conversation goes on about this product. */
  const turnTo = (product: Product, chips: string[]) => answer && change(talk.length - 1, { page, answer: { ...answer, about: product.id, next: chips } });
  const makeRoom = () => { if (onPhone()) onClose(); };

  /** Does in the cart what the answer says. Returns the cart from before, for Undo. */
  function act({ action }: Answer): CartLine[] | undefined {
    if (action?.do === 'coupon') setCode(action.code);
    if (action?.do === 'open') {
      location.hash = linkTo(action.page);
      setTimeout(makeRoom, READ_MS);
    }
    if (!action || action.do === 'coupon' || action.do === 'open') return;
    const before = now.current;
    if (action.do === 'clear') clearCart();
    else setLine(action.id, action.do === 'remove' ? 0 : action.qty + (action.do === 'add' ? held(before, action.id, action.size) : 0), action.size);
    if (action.do === 'add') flyToCart(box.current?.parentElement?.querySelector('.sa-about img'));
    return before;
  }
  function undo(index: number) {
    const { answer: done, before = [] } = talk[index];
    const id = done?.action && 'id' in done.action ? done.action.id : undefined;
    const touched = (line: CartLine) => !id || line.id === id;
    for (const line of now.current.filter(touched)) setLine(line.id, 0, line.size);
    for (const line of before.filter(touched)) setLine(line.id, line.qty, line.size);
    change(index, { undone: true });
  }

  useEffect(() => { // Other pages of the shop send a question with `dispatchEvent(new CustomEvent('ask-shopi', { detail: question }))`.
    const asked = (event: Event) => { ask((event as CustomEvent<string>).detail); };
    addEventListener('ask-shopi', asked);
    return () => removeEventListener('ask-shopi', asked);
  });

  async function ask(question: string, earlier = talk) {
    if (step || !question.trim()) return;
    const asked: Exchange = { question: question.trim(), page };
    setText('');
    setProblem('');
    setTalk([...earlier, asked]);
    setStep({ text: '' });
    try {
      const given = await askShopi({ who, text: asked.question, page, cart, talk: earlier }, setStep);
      setTalk([...earlier, { ...asked, answer: given, before: act(given) }]);
    } catch { /* The question stays without an answer, with a button to send it again. */ }
    setStep(null);
  }
  const send = (event: FormEvent) => {
    event.preventDefault();
    ask(text);
  };
  const add = (product: Product, size: string | undefined, card: Element | null) => {
    if (!put(product.id, size)) return false;
    flyToCart(card?.querySelector('img'));
    turnTo(product, [say.next.goes, say.next.cart, say.next.checkout]);
    return true;
  };
  const view = (product: Product) => {
    onProduct(product.id);
    makeRoom();
  };
  const [title, words] = welcome(page);

  return (
    <div className="sa-side" hidden={hidden}>
      <Head icon="spark" name="Shopi" tag="AI" text={`Knows all ${onSale().length} products here`} onClose={onClose}>
        {talk.length > 0 && <button onClick={() => { known.current = 0; setTalk([]); setProblem(''); input.current?.focus(); }} disabled={!!step} aria-label="Start again" title="Start again"><Sign name="again" /></button>}
      </Head>
      {answer?.wish && <p className="sa-wish"><Icon name="spark" /><span>{say.panel.wish}: <b>{answer.wish}</b></span><button onClick={() => change(talk.length - 1, { answer: { ...answer, wish: '' } })} aria-label="Forget this"><Icon name="close" /></button></p>}

      <div className="sa-talk" ref={box} role="log" aria-live="polite">
        {!talk.length && (
          <div className="sa-welcome" key={page}>
            <div className="sa-photos">{(opened ? [opened] : GREETERS.map((id) => productById(id))).map((product, index) => product && <i key={product.id} style={{ '--wait': `${150 + index * 70}ms` } as CSSProperties}><Photo product={product} sizes="104px" eager /></i>)}</div>
            <h2>{title}</h2>
            <p>{words}</p>
          </div>
        )}
        {talk.map(({ question, answer: one, before, undone }, index) => {
          const isLast = index === talk.length - 1;
          const its = PHRASES[one?.language ?? 'en'];
          return (
            <div className={`sa-turn ${index >= known.current ? 'is-fresh' : ''}`} key={index}>
              <p className="sa-mine">{question}</p>
              {!one && (step ? <Thinking step={step} /> : <p className="sa-problem" role="alert">That did not work. <button onClick={() => ask(question, talk.slice(0, -1))}>Try again</button></p>)}
              {one && <>
                <Words text={one.text} fresh={index >= known.current} />
                <div className="sa-more" style={{ '--wait': `${Math.min(one.text.split(' ').length * WORD_MS, ALL_WORDS_MS)}ms` } as CSSProperties}>
                  {one.quotes?.map(({ stars, text: said }) => <blockquote key={said}><span aria-label={`${stars} / 5`}>{'★'.repeat(stars)}<i>{'★'.repeat(5 - stars)}</i></span>{said}</blockquote>)}
                  {one.table && <Compared table={one.table} say={its} onView={view} />}
                  {one.cards.length > 0 && <ul>{one.cards.map((card, place) => (
                    <Item key={card.id} card={card} place={place} say={its} pick={one.cards.length > 1 && one.about === shownIn(one)[0] && card === one.cards[0]} waiting={isLast ? one.waiting : undefined}
                      onView={view} onAdd={add} onUndo={(product, size) => setLine(product.id, held(now.current, product.id, size) - 1, size)}
                      onAsk={(product) => { turnTo(product, askAbout(product, say)); input.current?.focus(); }} />
                  ))}</ul>}
                  {before && isLast && <p className="sa-undo">{undone ? its.panel.undone : <button onClick={() => undo(index)}><Sign name="again" />{its.panel.undo}</button>}</p>}
                  {one.link && <a className="sa-link" href={linkTo(one.link.page)} onClick={makeRoom}>{one.link.text}<Icon name="right" /></a>}
                  {one.products > 0 && <p className="sa-seen">{its.panel.seen(one.products, one.reviews)}</p>}
                </div>
              </>}
            </div>
          );
        })}
      </div>

      {problem && <p className="sa-problem" role="alert">{problem}</p>}
      <div className="sa-next" key={next.join()} aria-label="Suggestions" role="group">{next.map((chip) => <button key={chip} onClick={() => ask(chip)} disabled={!!step}>{chip}</button>)}</div>
      <form className="sa-ask" onSubmit={send}>
        {about && <p className="sa-about"><Photo product={about} sizes="24px" eager key={about.id} /><span>{about.name}</span></p>}
        <input ref={input} value={text} onChange={(event) => setText(event.target.value)} placeholder={say.panel.placeholder} aria-label="Your question" maxLength={MAX_MESSAGE} autoComplete="off" enterKeyHint="send" />
        {canListen && <Microphone tongue={language} onWords={setText} onSaid={() => ask(input.current!.value)} onProblem={setProblem} />}
        <button className="sa-send" disabled={!!step || !text.trim()} aria-label="Send"><Sign name="send" /></button>
      </form>

    </div>
  );
}
