/** The frame of the dashboard: login, top bar, tabs, search and guide. The menu is in Side.tsx. */

import { Component, Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { ROLES } from '../../src/roles';
import { skillsFor } from '../../src/skills';
import { api, LOGGED_OUT, useLive, useWaiting } from './api';
import { Bell } from './Bell';
import { MeContext, useMe, type Me } from './me';
import { calm, ringOnClick, usePill } from './motion';
import { pageFor, type Section } from './nav';
import { NewOrderAlert } from './Orders';
import { loadAll, VIEWS } from './pages';
import { keep, Palette } from './Palette';
import { Side } from './Side';
import { askAi, Avatar, Drawer, Icon, Loading, Toast } from './ui';

const Logo = () => <span className="logo"><span><Icon name="spark" /></span>Shopi</span>;

function Login({ onDone }: { onDone: () => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('login', 'POST', { password: new FormData(event.currentTarget).get('password') });
      onDone();
    } catch (problem) {
      setError((problem as Error).message);
      setBusy(false);
    }
  }
  return (
    <main className="login">
      <form onSubmit={submit}>
        <Logo />
        <h1>Merchant dashboard</h1>
        <p>For the shop owner and the team.</p>
        <label>Password or login code<input type="password" name="password" autoComplete="current-password" required autoFocus /></label>
        <button className="main" disabled={busy}>{busy ? 'Checking…' : 'Log in'}</button>
        {error && <p className="problem" role="alert">{error}</p>}
        <a href="/">Back to the shop</a>
      </form>
    </main>
  );
}

/** What stands after #/ in the address. When it leads to another page, the browser fades from one to the other. */
function useAddress() {
  const read = () => decodeURIComponent(location.hash.replace(/^#\/?/, ''));
  const [address, setAddress] = useState(read);
  const shown = useRef(address);
  useEffect(() => {
    const change = () => {
      const next = read();
      const samePage = pageFor(next).path === pageFor(shown.current).path;
      shown.current = next;
      if (samePage || calm.matches || document.hidden || !document.startViewTransition) return setAddress(next);
      document.startViewTransition(() => flushSync(() => setAddress(next))).ready.catch(() => {}); // They have already gone on to the next page.
    };
    addEventListener('hashchange', change);
    return () => removeEventListener('hashchange', change);
  }, []);
  return address;
}

const WIDE = matchMedia('(min-width: 861px)');
const useWide = () => useSyncExternalStore((tell) => { WIDE.addEventListener('change', tell); return () => WIDE.removeEventListener('change', tell); }, () => WIDE.matches);

function Guide({ address, onClose }: { address: string; onClose: () => void }) {
  const { actor } = useMe();
  const page = pageFor(address);
  const skills = skillsFor(actor.role).filter(({ area }) => area === page.area);
  return (
    <Drawer title={page.label} onClose={onClose}>
      <div className="order guide">
        <p>{page.about}</p>
        <section><h3>Good to know</h3><ul>{page.tips.map((tip) => <li key={tip}>{tip}</li>)}</ul></section>
        {skills.length > 0 && <section><h3>Let the AI do it</h3>{skills.map(({ id, title, about, ask }) => <button key={id} className="skill-link" onClick={() => { onClose(); askAi(ask, id); }}><Icon name="spark" /><span><b>{title}</b><small>{about}</small></span><Icon name="right" /></button>)}</section>}
        <section><h3>Keys</h3><dl className="keys"><dt><kbd>Ctrl</kbd> <kbd>K</kbd></dt><dd>Search from any page</dd><dt><kbd>↑</kbd> <kbd>↓</kbd></dt><dd>Walk through the menu</dd><dt><kbd>←</kbd> <kbd>→</kbd></dt><dd>Fold and unfold it, or read a chart day by day</dd><dt><kbd>Esc</kbd></dt><dd>Close what is open</dd></dl></section>
      </div>
    </Drawer>
  );
}

function SectionTabs({ section, current }: { section: Section; current: string }) {
  const { can } = useMe();
  const track = usePill<HTMLElement>(current);
  return <nav className="tabs" aria-label={section.label} ref={track}>{section.pages.filter(({ needs }) => can('GET', needs)).map(({ path, label }) => <a key={path} href={`#/${path}`} aria-current={path === current ? 'page' : undefined}>{label}</a>)}</nav>;
}

/** Keeps the menu usable when a page fails, for example because the shop was updated while it was open. */
class Safe extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  render() {
    return this.state.failed ? <div className="nothing" role="alert"><Icon name="alert" /><b>This page could not be shown</b><p>Load it again. Your shop is not affected.</p><button className="small" onClick={() => location.reload()}>Load it again</button></div> : this.props.children;
  }
}

function Frame({ error }: { error: string }) {
  const { actor, counts, can } = useMe();
  const address = useAddress();
  const waiting = useWaiting();
  const wide = useWide();
  const [small, setSmall] = useState(() => localStorage.getItem('menu') === 'small');
  const [menu, setMenu] = useState(false);
  const [searching, setSearching] = useState(false);
  const [guiding, setGuiding] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const content = useRef<HTMLElement>(null);
  const open = can('GET', pageFor(address).needs) ? address : 'tasks'; // A person who may not open this page starts with the tasks.
  const page = pageFor(open);
  const first = page.section.pages.find(({ needs }) => can('GET', needs))!;

  useEffect(() => { scrollTo(0, 0); document.title = `${page.label} | Shopi`; }, [page.path]);
  useEffect(() => keep(open), [open]);
  useEffect(() => {
    const soon = setTimeout(loadAll, 1200);
    const press = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); setSearching(true); }
      if (event.key === 'Escape') { closeMenus(event); setMenu(false); }
    };
    // A dropdown closes on Escape, on a click elsewhere and when one of its links is used.
    const closeMenus = ({ type, target }: Event) => document.querySelectorAll<HTMLDetailsElement>('details.menu[open]').forEach((one) => { if (type === 'keydown' || !one.contains(target as Node) || (target as Element).closest('a')) one.open = false; });
    addEventListener('keydown', press);
    addEventListener('click', closeMenus);
    addEventListener('click', ringOnClick, true);
    return () => { clearTimeout(soon); removeEventListener('keydown', press); removeEventListener('click', closeMenus); removeEventListener('click', ringOnClick, true); };
  }, []);
  useEffect(() => {
    if (!menu) return;
    document.querySelector<HTMLElement>('.side .here .row')?.focus({ preventScroll: true });
    return () => opener.current?.focus({ preventScroll: true });
  }, [menu]);
  const closeSearch = useCallback(() => setSearching(false), []);
  const closeGuide = useCallback(() => setGuiding(false), []);
  const fold = () => {
    if (!wide) return setMenu(false);
    localStorage.setItem('menu', small ? 'wide' : 'small');
    setSmall(!small);
  };
  return (
    <div className={`dashboard ${small && wide ? 'small-menu' : ''}`}>
      <button className="skip" onClick={() => content.current!.focus()}>Go to the page</button>
      <Side address={open} rail={small && wide} open={menu} onPick={() => setMenu(false)} onFold={fold} />
      {menu && <div className="shade menu-shade" onClick={() => setMenu(false)} />}
      <div className="body" inert={menu}>
        <header className="topbar">
          <button className="round menu-button" ref={opener} onClick={() => setMenu(true)} aria-label="Open the menu" aria-expanded={menu}><Icon name="menu" /></button>
          <nav className="crumbs" aria-label="Where you are">{page.section.label !== page.label && <><a href={`#/${first.path}`}>{page.section.label}</a><Icon name="right" /></>}<b aria-current="page">{page.label}</b></nav>
          <button className="find" onClick={() => setSearching(true)}><Icon name="search" /><span>Search orders, products, customers</span><kbd>Ctrl K</kbd></button>
          <button className="guide-button" onClick={() => setGuiding(true)}><Icon name="guide" /><span>Guide</span></button>
          <button className="ask" onClick={() => askAi()}><Icon name="spark" /><span>Ask AI</span></button>
          <Bell />
          <details className="menu account"><summary aria-label="Your account"><Avatar name={actor.name} /><Icon name="down" /></summary>
            <div>
              <p><b>{actor.name}</b><small>{ROLES[actor.role].about}</small></p>
              {can('GET', '/team') && <a href="#/team"><Icon name="team" />Team</a>}
              <a href="/" target="_blank" rel="noopener"><Icon name="shop" />Open the shop</a>
              <button onClick={async () => { await api('logout', 'POST'); dispatchEvent(new Event(LOGGED_OUT)); }}><Icon name="back" />Log out</button>
            </div></details>
        </header>
        <div className="subnav">
          <SectionTabs key={page.section.id} section={page.section} current={page.path} />
          <span className={`live ${error ? 'behind' : ''}`} title="New every minute, and at once after a change">{error ? 'Not connected' : 'Live'}</span>
          <i className={`sweep ${waiting ? 'on' : ''}`} />
        </div>
        <main className="page" key={page.path} ref={content} tabIndex={-1} aria-busy={waiting}>
          <Safe><Suspense fallback={<Loading />}>{VIEWS[page.path](open.slice(page.path.length).replace(/^\//, ''))}</Suspense></Safe>
        </main>
      </div>
      {searching && <Palette onClose={closeSearch} />}
      {guiding && <Guide address={open} onClose={closeGuide} />}
      <NewOrderAlert count={counts.new ?? 0} />
      <Toast />
    </div>
  );
}

export function Dashboard() {
  const [out, setOut] = useState(false);
  const { data: me, error, reload } = useLive<Me>(out ? null : 'ops/me');
  useEffect(() => {
    const leave = () => setOut(true);
    addEventListener(LOGGED_OUT, leave);
    return () => removeEventListener(LOGGED_OUT, leave);
  }, []);
  if (out) return <Login onDone={() => { setOut(false); reload(); }} />;
  if (!me) return <main className="start">{error ? <p role="alert">{error}</p> : <Logo />}</main>;
  return <MeContext value={me}><Frame error={error} /></MeContext>;
}
