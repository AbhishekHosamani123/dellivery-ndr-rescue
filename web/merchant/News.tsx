/** What just happened in the shop. The server says it on an open line, so the pages can be new at once. */

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { News as Item } from '../../src/news';
import { tellPages } from './api';
import { useMe } from './me';
import { pageFor } from './nav';
import { Icon } from './ui';
import './news.css';

const MOST = 3;
const STAYS = 9000;
const LEAVES = 220;
/** In seconds. A lost line is opened again, later each time. */
const FIRST_WAIT = 2;
const LONGEST_WAIT = 300;

function useNews(onNews: (news: Item) => void) {
  useEffect(() => {
    let line: WebSocket;
    let timer = 0;
    let wait = FIRST_WAIT;
    let over = false;
    const open = () => {
      line = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api/ops/live`);
      line.onopen = () => {
        if (wait > FIRST_WAIT) tellPages(); // Something may have happened while the line was closed.
        wait = FIRST_WAIT;
      };
      line.onmessage = ({ data }) => {
        tellPages();
        const news = JSON.parse(data as string) as Item | null;
        if (news) onNews(news);
      };
      line.onclose = () => {
        if (over) return;
        timer = window.setTimeout(open, wait * 1000);
        wait = Math.min(wait * 2, LONGEST_WAIT);
      };
    };
    open();
    return () => { over = true; clearTimeout(timer); line.close(); };
  }, []);
}

/** The page itself shows this news already, and a card could cover a button there. */
const isOpen = ({ link }: Item) => pageFor(link) === pageFor(decodeURIComponent(location.hash.replace(/^#\/?/, '')));

type Card = Item & { id: number; leaves?: boolean };
let lastId = 0;

/** Small cards in the corner, the newest in front. They fan out under the pointer, and wait while someone reads them. */
export function News() {
  const { can } = useMe();
  const [cards, setCards] = useState<Card[]>([]);
  const [reading, setReading] = useState(false);
  const close = (id: number) => {
    setCards((all) => all.map((card) => (card.id === id ? { ...card, leaves: true } : card)));
    setTimeout(() => setCards((all) => all.filter((card) => card.id !== id)), LEAVES);
  };
  const show = useRef<(news: Item) => void>(null!);
  show.current = (news) => can('GET', pageFor(news.link).needs) && !isOpen(news) && setCards((all) => [...all, { ...news, id: ++lastId }].slice(-MOST));
  useNews((news) => show.current(news));

  useEffect(() => {
    const change = () => setCards((all) => all.filter((card) => !isOpen(card)));
    addEventListener('hashchange', change);
    return () => removeEventListener('hashchange', change);
  }, []);

  const oldest = cards.find(({ leaves }) => !leaves)?.id;
  useEffect(() => {
    if (!oldest || reading) return;
    const timer = setTimeout(() => close(oldest), STAYS);
    return () => clearTimeout(timer);
  }, [oldest, reading]);

  return (
    <ul className="news" role="status" onPointerEnter={() => setReading(true)} onPointerLeave={() => setReading(false)} onFocus={() => setReading(true)} onBlur={() => setReading(false)}>
      {cards.map(({ id, title, detail, link, tone, leaves }, index) => (
        <li key={id} className={`${tone ?? ''} ${leaves ? 'leaves' : ''}`} style={{ '--depth': cards.length - 1 - index } as CSSProperties}>
          <a href={`#/${link}`} onClick={() => close(id)}><i><Icon name={pageFor(link).section.icon} /></i><span><b>{title}</b>{detail && <small>{detail}</small>}</span></a>
          <button className="round" onClick={() => close(id)} aria-label="Close this message"><Icon name="close" /></button>
        </li>
      ))}
    </ul>
  );
}
