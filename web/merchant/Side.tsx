/** The menu: sections with their pages on a tree. It folds to a thin rail with the pages beside it, and slides in on phones. */

import { Fragment, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { ROLES } from '../../src/roles';
import { useMe } from './me';
import { calm } from './motion';
import { pageFor, SECTIONS, type Page, type Section } from './nav';
import { rowsOf, shared, wayTo, wholeTree, type Trunk } from './tree';
import { Avatar, Icon } from './ui';
import './side.css';

/** The pages of a section hang under its icon, the pages of a group under the group's name. */
const SECTION: Trunk = { x: 19.5, end: 31 };
const GROUP: Trunk = { x: 43.5, end: 55 };

/** Rows on a trunk. A line is lit from the top down to row number `lit`, and travels when another row is opened. */
function Tree({ trunk, lit, children }: { trunk: Trunk; lit: number; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [rows, setRows] = useState<number[]>([]);
  useLayoutEffect(() => {
    const measure = () => {
      const now = [...box.current!.querySelectorAll<HTMLElement>(':scope > div > .row')].map((row) => row.offsetTop + row.offsetHeight / 2);
      setRows((old) => (String(old) === String(now) ? old : now));
    };
    const resized = new ResizeObserver(measure); // Also runs while a group unfolds, and when the web font arrives.
    resized.observe(box.current!);
    return () => resized.disconnect();
  }, []);
  return (
    <div className="tree" ref={box}>
      <svg aria-hidden="true">
        <path d={wholeTree(trunk, rows)} />
        {rows.map((y, row) => <path key={row} className={row === lit ? 'lit here' : 'lit'} pathLength="1" d={wayTo(trunk, y)} style={{ '--lit': row === lit ? 1 : lit < 0 ? 0 : shared(trunk, y, rows[lit]) } as CSSProperties} />)}
      </svg>
      {children}
    </div>
  );
}

const Fold = ({ open, children }: { open: boolean; children: ReactNode }) => <div className={`fold ${open ? 'open' : ''}`} inert={!open}><div>{children}</div></div>;
const Waiting = ({ count }: { count: number }) => count > 0 && <b key={count} aria-label={`${count} waiting`}>{count > 99 ? '99+' : count}</b>;

/** What waits for a person on these pages, all together. */
function useWaiting() {
  const { counts, needsOps, proposals } = useMe();
  const waiting: Record<string, number> = { orders: counts.new ?? 0, deliveries: needsOps, 'campaigns/approve': proposals };
  return (pages: Page[]) => pages.reduce((sum, { path }) => sum + (waiting[path] ?? 0), 0);
}

/** What is unfolded: the place you are at, and what you opened yourself. This browser remembers your choice. */
function useFolds(here: string[], path: string) {
  const [chosen, setChosen] = useState<Record<string, boolean>>(() => JSON.parse(localStorage.getItem('menu-open') ?? '{}'));
  useEffect(() => localStorage.setItem('menu-open', JSON.stringify(chosen)), [chosen]);
  // Whoever opens a page sees its row, also when they folded its section before.
  useEffect(() => setChosen((old) => Object.fromEntries(Object.entries(old).filter(([id, open]) => open || !here.includes(id)))), [path]);
  const isOpen = (id: string) => chosen[id] ?? here.includes(id);
  return { isOpen, toggle: (id: string) => setChosen((old) => ({ ...old, [id]: !isOpen(id) })) };
}

interface Menu extends ReturnType<typeof useFolds> { here: string; onPick: () => void }

function Pages({ section, menu: { here, isOpen, toggle, onPick } }: { section: Section; menu: Menu }) {
  const waiting = useWaiting();
  const rows = rowsOf(section.pages);
  const at = (pages: Page[]) => pages.findIndex(({ path }) => path === here);
  const link = (page: Page) => <a className="row" href={`#/${page.path}`} aria-current={page.path === here ? 'page' : undefined} onClick={onPick}><span>{page.label}</span><Waiting count={waiting([page])} /></a>;
  return (
    <Tree trunk={SECTION} lit={rows.findIndex((row) => at(row) >= 0)}>
      {rows.map((row) => {
        if (row.length === 1) return <div key={row[0].path}>{link(row[0])}</div>;
        const id = `${section.id}/${row[0].under}`;
        const open = isOpen(id);
        return (
          <div key={id}>
            <button className="row" aria-expanded={open} onClick={() => toggle(id)}><span>{row[0].under}</span>{!open && waiting(row) ? <Waiting count={waiting(row)} /> : <small>{row.length}</small>}<Icon name="right" /></button>
            <Fold open={open}><Tree trunk={GROUP} lit={at(row)}>{row.map((page) => <div key={page.path}>{link(page)}</div>)}</Tree></Fold>
          </div>
        );
      })}
    </Tree>
  );
}

/** `rail` is the thin menu. `open` slides the menu in on phones. */
export function Side({ address, rail, open, onFold, onPick }: { address: string; rail: boolean; open: boolean; onFold: () => void; onPick: () => void }) {
  const { actor, can } = useMe();
  const waiting = useWaiting();
  const { path, under, section: { id: here } } = pageFor(address);
  const folds = useFolds([here, `${here}/${under}`], path);
  const list = useRef<HTMLDivElement>(null);
  const [beside, setBeside] = useState<{ section: Section; top: number } | null>(null);
  const timer = useRef(0);
  const sections = SECTIONS.map((section) => ({ ...section, pages: section.pages.filter(({ needs }) => can('GET', needs)) })).filter(({ pages }) => pages.length);

  // The pages beside the rail wait a moment, so they do not flash when the mouse only passes by.
  const show = (what: typeof beside, wait: number) => { clearTimeout(timer.current); timer.current = window.setTimeout(() => setBeside(what), wait); };
  const pick = () => { show(null, 0); onPick(); };
  const menu = { ...folds, here: path, onPick: pick };

  // The ends of the list fade out only where more is hidden.
  useEffect(() => {
    const box = list.current!;
    const fade = () => {
      box.style.setProperty('--above', `${Math.min(28, box.scrollTop)}px`);
      box.style.setProperty('--below', `${Math.min(28, box.scrollHeight - box.clientHeight - box.scrollTop)}px`);
    };
    const resized = new ResizeObserver(fade);
    [box, box.firstElementChild!].forEach((one) => resized.observe(one));
    box.addEventListener('scroll', fade, { passive: true });
    return () => { resized.disconnect(); box.removeEventListener('scroll', fade); };
  }, []);
  useEffect(() => {
    const unfolded = setTimeout(() => list.current!.querySelector('[aria-current], .here .row')?.scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' }), 320);
    return () => clearTimeout(unfolded);
  }, [path, rail]);

  // The marker belongs to the open section's row, so it moves along when rows above unfold. Here it glides over from the old one, on the curve of --unfold.
  const was = useRef(here);
  useLayoutEffect(() => {
    const [from, to] = [was.current, here].map((id) => list.current!.querySelector(`#menu-${id} .marker`));
    was.current = here;
    if (!from || !to || from === to || calm.matches) return;
    to.animate([{ transform: `translateY(${from.getBoundingClientRect().top - to.getBoundingClientRect().top}px)` }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
  }, [here]);

  /** Up, down, Home and End walk through the rows. Right and left unfold and fold them. */
  function keys(event: KeyboardEvent<HTMLElement>) {
    const row = (event.target as HTMLElement).closest<HTMLElement>('.row');
    if (!row) return;
    const panel = row.closest('.beside');
    const rows = [...event.currentTarget.querySelectorAll<HTMLElement>('.row')].filter((one) => !one.closest('[inert]') && one.closest('.beside') === panel);
    const at = rows.indexOf(row);
    const fold = row.ariaExpanded ? row : row.parentElement!.querySelector<HTMLElement>(':scope > .caret');
    const step = (to?: HTMLElement | null) => to?.focus();
    const moves: Record<string, () => void> = {
      ArrowDown: () => step(rows[at + 1]), ArrowUp: () => step(rows[at - 1]), Home: () => step(rows[0]), End: () => step(rows.at(-1)),
      ArrowRight: () => (rail && !panel ? step(event.currentTarget.querySelector<HTMLElement>('.beside .row')) : fold?.ariaExpanded === 'false' ? fold.click() : step(rows[at + 1])),
      ArrowLeft: () => (panel && !fold ? step(list.current!.querySelector<HTMLElement>(`#menu-${beside!.section.id} .row`)) : fold?.ariaExpanded === 'true' ? fold.click() : step(row.closest('.fold')?.parentElement!.querySelector<HTMLElement>('.row'))),
    };
    if (event.key === 'Escape') show(null, 0);
    if (!moves[event.key]) return;
    event.preventDefault();
    moves[event.key]();
  }

  return (
    <nav className={`side ${open ? 'is-open' : ''}`} aria-label="Pages" onKeyDown={keys}>
      <div className="side-top">
        <a className="logo" href="#/" title="Shopi" onClick={pick}><span><Icon name="spark" /></span>{!rail && 'Shopi'}</a>
        <button className="round" onClick={onFold} aria-label={rail ? 'Open the menu' : 'Fold the menu'} aria-expanded={!rail}><Icon name="sidebar" /></button>
      </div>
      <div className="side-list" ref={list}><div>
        {sections.map((section, index) => {
          const { id, group, label, short = label, icon, pages } = section;
          const several = pages.length > 1;
          const unfolded = !rail && folds.isOpen(id);
          const besides = rail && several && {
            onPointerEnter: ({ currentTarget }: { currentTarget: Element }) => show({ section, top: currentTarget.getBoundingClientRect().top }, beside ? 0 : 90), onPointerLeave: () => show(null, 180),
            onFocus: ({ currentTarget }: { currentTarget: Element }) => show({ section, top: currentTarget.getBoundingClientRect().top }, 0), onBlur: () => show(null, 60),
          };
          return (
            <Fragment key={id}>
              {group !== sections[index - 1]?.group && <h2>{group}</h2>}
              <div id={`menu-${id}`} className={`section ${id === here ? 'here' : ''}`} {...besides}>
                <div className="head">
                  <i className="marker" />
                  <a className="row" href={`#/${pages[0].path}`} aria-current={!several && id === here ? 'page' : undefined} onClick={pick}><Icon name={icon} /><span>{rail ? short : label}</span>{!unfolded && <Waiting count={waiting(pages)} />}</a>
                  {!rail && several && <button className="caret" aria-label={`Pages of ${label}`} aria-expanded={unfolded} onClick={() => folds.toggle(id)}><Icon name="right" /></button>}
                </div>
                {!rail && several && <Fold open={unfolded}><Pages section={section} menu={menu} /></Fold>}
              </div>
            </Fragment>
          );
        })}
      </div></div>
      <div className="side-foot">
        <a className="row" href="/" target="_blank" rel="noopener"><Icon name="shop" /><span>{rail ? 'Shop' : 'Open the shop'}</span></a>
        <div className="person" title={rail ? actor.name : undefined}><Avatar name={actor.name} />{!rail && <span><b>{actor.name}</b><small>{ROLES[actor.role].name}</small></span>}</div>
      </div>
      {rail && beside && (
        <div className="beside" style={{ top: Math.min(beside.top, innerHeight - beside.section.pages.length * 32 - 110) }} onPointerEnter={() => clearTimeout(timer.current)} onPointerLeave={() => show(null, 180)} onFocus={() => clearTimeout(timer.current)} onBlur={() => show(null, 60)}>
          <div key={beside.section.id}><h2><Icon name={beside.section.icon} />{beside.section.label}</h2><Pages section={beside.section} menu={menu} /></div>
        </div>
      )}
    </nav>
  );
}
