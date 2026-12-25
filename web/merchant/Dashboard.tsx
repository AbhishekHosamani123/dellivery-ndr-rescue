/** The frame of the dashboard: login, menu, top bar, search and guide. */

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { may, ROLES } from '../../src/roles';
import { skillsFor } from '../../src/skills';
import { useSlider } from '../shop/motion';
import { Activity } from './Activity';
import { AskAi } from './AskAi';
import { api, LOGGED_OUT, useLive } from './api';
import { Board } from './Board';
import { Campaigns } from './Campaigns';
import { Customers } from './Customers';
import { Deliveries, Rules } from './Deliveries';
import { Ideas } from './Ideas';
import { MeContext, useMe, type Me } from './me';
import { Money } from './Money';
import { pageFor, SECTIONS } from './nav';
import { NewOrderAlert, Orders } from './Orders';
import { Overview } from './Overview';
import { Palette } from './Palette';
import { Products, Reviews } from './Products';
import { Reports } from './Reports';
import { Tasks } from './Tasks';
import { Team } from './Team';
import { Avatar, Drawer, Icon, Loading, Toast } from './ui';
import { WhatsApp } from './WhatsApp';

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
        <span className="logo"><span><Icon name="spark" /></span>Shopi</span>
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

function useAddress() {
  const read = () => decodeURIComponent(location.hash.replace(/^#\/?/, ''));
  const [address, setAddress] = useState(read);
  useEffect(() => {
    const change = () => setAddress(read());
    addEventListener('hashchange', change);
    return () => removeEventListener('hashchange', change);
  }, []);
  return address;
}

function Guide({ address, onClose }: { address: string; onClose: () => void }) {
  const { actor } = useMe();
  const page = pageFor(address);
  const skills = skillsFor(actor.role).filter(({ area }) => area === page.area);
  return (
    <Drawer title={page.label} onClose={onClose}>
      <div className="order guide">
        <p>{page.about}</p>
        <section><h3>Good to know</h3><ul>{page.tips.map((tip) => <li key={tip}>{tip}</li>)}</ul></section>
        {skills.length > 0 && <section><h3>Let your AI app do it</h3>{skills.map(({ id, title, about }) => <a key={id} className="skill-link" href={`#/ai/${id}`} onClick={onClose}><Icon name="spark" /><span><b>{title}</b><small>{about}</small></span><Icon name="right" /></a>)}</section>}
        <section><h3>Keys</h3><p><kbd>Ctrl</kbd> <kbd>K</kbd> opens the search from any page.</p></section>
      </div>
    </Drawer>
  );
}

function Side({ address, small, onSmall, open, onPick }: { address: string; small: boolean; onSmall: () => void; open: boolean; onPick: () => void }) {
  const { actor, counts, needsOps, proposals, can } = useMe();
  const current = pageFor(address);
  const waiting: Record<string, number> = { orders: counts.new ?? 0, deliveries: needsOps, 'campaigns/approve': proposals };
  let group = '';
  return (
    <nav className={`side ${open ? 'is-open' : ''}`} aria-label="Pages">
      <div className="side-top"><a className="logo" href="#/" title="Shopi"><span><Icon name="spark" /></span><em>Shopi</em></a>
        <button className="round" onClick={onSmall} aria-label={small ? 'Open the menu' : 'Fold the menu'} aria-expanded={!small}><Icon name="sidebar" /></button></div>
      <div className="side-list">
        {SECTIONS.map((section) => {
          const pages = section.pages.filter(({ needs }) => can('GET', needs));
          if (!pages.length) return null;
          const here = section.id === current.section.id;
          const sum = pages.reduce((all, { path }) => all + (waiting[path] ?? 0), 0);
          const title = section.group !== group && (group = section.group);
          return (
            <div key={section.id}>
              {title && <h2><em>{title}</em></h2>}
              <a className={`section ${here ? 'here' : ''}`} href={`#/${pages[0].path}`} title={small ? section.label : undefined} aria-current={here && pages.length === 1 ? 'page' : undefined} onClick={onPick}><Icon name={section.icon} /><em>{section.label}</em>{sum > 0 && !here && <b aria-label={`${sum} waiting`}>{sum}</b>}{pages.length > 1 && <Icon name="right" />}</a>
              {pages.length > 1 && (
                <div className={`tree ${here ? 'open' : ''}`} inert={!here || small}><div>
                  {pages.map(({ path, label }) => <a key={path} href={`#/${path}`} aria-current={current.path === path ? 'page' : undefined} onClick={onPick}>{label}{waiting[path] > 0 && <b aria-label={`${waiting[path]} waiting`}>{waiting[path]}</b>}</a>)}
                </div></div>
              )}
            </div>
          );
        })}
      </div>
      <a className="section" href="/" target="_blank" rel="noopener" title="Open the shop"><Icon name="shop" /><em>Open the shop</em></a>
      <div className="person"><Avatar name={actor.name} /><em><b>{actor.name}</b><small>{ROLES[actor.role].name}</small></em></div>
    </nav>
  );
}

function SubTabs({ address, right }: { address: string; right: ReactNode }) {
  const { can } = useMe();
  const { section, path: current } = pageFor(address);
  const box = useSlider<HTMLDivElement>(current);
  return (
    <div className="subnav">
      <nav className="tabs" aria-label={section.label} ref={box}>{section.pages.filter(({ needs }) => can('GET', needs)).map(({ path, label }) => <a key={path} href={`#/${path}`} aria-current={path === current ? 'page' : undefined}>{label}</a>)}</nav>
      {right}
    </div>
  );
}

const Clock = ({ error }: { error: string }) => <span className={`live ${error ? 'behind' : ''}`}>{error ? 'Not connected' : 'Live'}</span>;

function PageBody({ address }: { address: string }) {
  const { path } = pageFor(address);
  const argument = address.slice(path.length).replace(/^\//, '');
  switch (path) {
    case 'tasks': return <Tasks argument={argument} />;
    case 'activity': return <Activity />;
    case 'orders': return <Orders argument={argument} />;
    case 'board': return <Board />;
    case 'deliveries': return <Deliveries awb={argument} />;
    case 'rules': return <Rules />;
    case 'products': return <Products argument={argument} />;
    case 'ideas': return <Ideas />;
    case 'reviews': return <Reviews />;
    case 'customers': return <Customers argument={argument} />;
    case 'campaigns': return <Campaigns tab="" argument={argument} />;
    case 'campaigns/approve': case 'campaigns/results': case 'campaigns/coupons': return <Campaigns tab={path.slice(10)} argument="" />;
    case 'whatsapp': return <WhatsApp />;
    case 'money': return <Money />;
    case 'reports': return <Reports />;
    case 'ai': return <AskAi argument={argument} />;
    case 'team': return <Team />;
    default: return <Overview />;
  }
}

export function Dashboard() {
  const address = useAddress();
  const page = pageFor(address);
  const [out, setOut] = useState(false);
  const [small, setSmall] = useState(() => localStorage.getItem('menu') === 'small');
  const [menu, setMenu] = useState(false);
  const [searching, setSearching] = useState(false);
  const [guiding, setGuiding] = useState(false);
  const { data: me, error, reload } = useLive<Me>(out ? null : 'ops/me');
  useEffect(() => {
    const leave = () => setOut(true);
    const press = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); setSearching(true); }
    };
    addEventListener(LOGGED_OUT, leave);
    addEventListener('keydown', press);
    return () => { removeEventListener(LOGGED_OUT, leave); removeEventListener('keydown', press); };
  }, []);
  useEffect(() => { scrollTo(0, 0); document.title = `${page.label} | Shopi`; }, [page.path]);
  const closeSearch = useCallback(() => setSearching(false), []);
  const closeGuide = useCallback(() => setGuiding(false), []);
  if (out) return <Login onDone={() => { setOut(false); reload(); }} />;
  if (!me) return <Loading error={error} />;
  // A person who may not open this page starts with the tasks.
  const open = SECTIONS.some(({ pages }) => pages.some(({ path, needs }) => path === page.path && may(me.actor.role, 'GET', needs))) ? address : 'tasks';
  return (
    <MeContext value={me}>
      <div className={`dashboard ${small ? 'small-menu' : ''}`}>
        <Side address={open} small={small} open={menu} onPick={() => setMenu(false)} onSmall={() => { setMenu(false); if (matchMedia('(min-width: 861px)').matches) { localStorage.setItem('menu', small ? 'wide' : 'small'); setSmall(!small); } }} />
        {menu && <div className="shade menu-shade" onClick={() => setMenu(false)} />}
        <div className="body">
          <header className="topbar">
            <button className="round menu-button" onClick={() => setMenu(true)} aria-label="Open the menu"><Icon name="menu" /></button>
            <span className="store"><Avatar name="Shopi India" /><span><b>Shopi</b><small>India</small></span></span>
            <strong>{pageFor(open).section.label}</strong>
            <button className="find" onClick={() => setSearching(true)}><Icon name="search" /><span>Search orders, products, customers</span><kbd>Ctrl K</kbd></button>
            <button className="guide-button" onClick={() => setGuiding(true)}><Icon name="guide" /><span>Guide</span></button>
            <a className="ask" href={`#/ai/${pageFor(open).area}`}><Icon name="spark" />Ask AI</a>
            <details className="menu account"><summary aria-label="Your account"><Avatar name={me.actor.name} /><Icon name="down" /></summary>
              <div><p><b>{me.actor.name}</b><small>{ROLES[me.actor.role].about}</small></p><button onClick={async () => { await api('logout', 'POST'); setOut(true); }}>Log out</button></div></details>
          </header>
          <SubTabs address={open} right={<Clock error={error} />} />
          <main className="page" key={pageFor(open).path}><PageBody address={open} /></main>
        </div>
        {searching && <Palette onClose={closeSearch} />}
        {guiding && <Guide address={open} onClose={closeGuide} />}
        <NewOrderAlert count={me.counts.new ?? 0} />
        <Toast />
      </div>
    </MeContext>
  );
}
