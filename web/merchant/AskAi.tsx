/** Run the shop from ChatGPT, Claude or Gemini: connect once, then choose a job and ask for it there. */

import { useCallback, useEffect, useRef, useState } from 'react';
import { GUEST } from '../../src/roles';
import { skillsFor, type Area, type Skill } from '../../src/skills';
import { api, useLive } from './api';
import { useMe } from './me';
import { calm } from './motion';
import { askAi, Badge, Copy, Do, Drawer, go, Icon, Loading, PageTitle, Tabs, toast, when } from './ui';

interface Connection { id: string; name: string; host: string; canChange: boolean; contacts?: boolean; at: number; person?: string }
interface App { name: string; by: string; finds: RegExp; site: string; asks?: (text: string) => string; steps: string[]; note: string; command?: string }

const ADDRESS = `${location.origin}/mcp`;
const APPS: Record<string, App> = {
  chatgpt: {
    name: 'ChatGPT', by: 'OpenAI', finds: /chatgpt|openai/i, site: 'https://chatgpt.com/', asks: (text) => `https://chatgpt.com/?q=${encodeURIComponent(text)}`,
    steps: ['Open ChatGPT in a web browser and go to Plugins.', 'Choose the plus button, then Add custom MCP server.', 'Type the name Shopi, paste the address, and choose OAuth.'],
    note: 'This depends on your plan. OpenAI lists it for Business, Enterprise and Edu.',
  },
  claude: {
    name: 'Claude', by: 'Anthropic', finds: /claude/i, site: 'https://claude.ai/customize/connectors', asks: (text) => `https://claude.ai/new?q=${encodeURIComponent(text)}`,
    steps: ['Open Customize, then Connectors in Claude.', 'Choose Add, then Add custom connector.', 'Type the name Shopi, paste the address, and choose Connect.'],
    note: 'The Free plan allows one custom connector.',
  },
  gemini: {
    name: 'Gemini', by: 'Google', finds: /gemini|google/i, site: 'https://gemini.google.com/',
    steps: ['Open Gemini and go to Customize, then Connectors.', 'Choose Custom and paste the address.', 'Choose Connect.'],
    note: 'Google may not offer this in your country yet. Gemini CLI works everywhere it can be installed.',
  },
  other: {
    name: 'Another app', by: 'Gemini CLI, Cursor, Claude Code', finds: /^(?!.*(chatgpt|openai|claude\.ai|gemini\.google)).*/i, site: '',
    steps: ['Give your app the address. It needs nothing else.', 'For Gemini CLI, run the command below, then type /mcp auth shopi.'],
    note: 'Any app that supports MCP works.', command: `gemini mcp add --transport http shopi ${ADDRESS}`,
  },
};
const AREAS: Record<Area, string> = { orders: 'Orders', deliveries: 'Deliveries', products: 'Products', customers: 'Customers', campaigns: 'Campaigns', money: 'Profit', team: 'Team' };
const say = (skill: Skill) => `In my Shopi shop: ${skill.ask} Follow the shop's skill "${skill.id}".`;

function Job({ skill, app, onClose }: { skill: Skill; app: App; onClose: () => void }) {
  const mayLook = useMe().can('GET', '/activity');
  return (
    <Drawer title={skill.title} onClose={onClose}>
      <div className="order job">
        <p>{skill.about}</p>
        <section><h3>1. Say this in {app.name}</h3><Copy text={say(skill)} />{app.site && <OpenButton app={app} text={say(skill)} className="main" />}</section>
        <section><h3>2. {app.name} then works like this</h3><ol className="job-steps">{skill.plain.map((step) => <li key={step}>{step}</li>)}</ol></section>
        <section><h3>3. Check the result</h3><p>{skill.changes ? 'It is told to ask you before every change, and most AI apps also ask you to allow it. The shop writes down each change.' : 'It only reads. Nothing in your shop changes.'}</p>{skill.changes && mayLook && <a href="#/activity">Open Activity</a>}</section>
      </div>
    </Drawer>
  );
}

/** Also copies the text, because not every app fills it in. */
const OpenButton = ({ app, text, className }: { app: App; text: string; className: string }) => (
  <a className={className} href={app.asks?.(text) ?? app.site} target="_blank" rel="noopener noreferrer" onClick={() => navigator.clipboard.writeText(text).then(() => toast('Copied too. If the box is empty, paste it.'), () => {})}><Icon name="open" />Ask in {app.name}</a>
);

/** `argument` is an area of the shop or one job. */
export function AskAi({ argument }: { argument: string }) {
  const { actor } = useMe();
  const { data, error, reload } = useLive<Connection[]>('ops/connections');
  const [picked, setPicked] = useState(() => localStorage.getItem('ai-app') ?? '');
  const [again, setAgain] = useState(false);
  const skills = skillsFor(actor.role);
  const job = skills.find(({ id }) => id === argument);
  const [area, setArea] = useState(argument in AREAS ? argument : '');
  const jobs = useRef<HTMLElement>(null);
  useEffect(() => { if (argument in AREAS) setArea(argument); }, [argument]);
  const close = useCallback(() => go('ai'), []);
  if (!data) return <Loading error={error} />;
  const connected = (id: string) => data.find(({ name, host }) => APPS[id].finds.test(`${name} ${host}`));
  const chosen = picked in APPS ? picked : Object.keys(APPS).find((id) => connected(id)) ?? 'chatgpt';
  const app = APPS[chosen];
  const link = connected(chosen);
  const areas = (Object.keys(AREAS) as Area[]).filter((one) => skills.some((skill) => skill.area === one));
  const shown = area && areas.includes(area as Area) ? skills.filter((skill) => skill.area === area) : skills;
  const choose = (id: string) => { setPicked(id); setAgain(false); localStorage.setItem('ai-app', id); };
  return (
    <>
      <PageTitle title="AI apps" about="Run your shop from the AI app you already use. Connect it once, then just ask."><button className="plain" onClick={() => askAi()}><Icon name="spark" />Ask right here instead</button></PageTitle>
      <ol className="stepper" aria-label="Steps">
        <li className="done"><i><Icon name="check" /></i>Choose your app</li>
        <li className={link ? 'done' : 'now'}><i>{link ? <Icon name="check" /> : 2}</i>Connect it once</li>
        <li className={link ? 'now' : ''}><i>3</i>Ask for a job</li>
      </ol>

      <div className="apps" role="group" aria-label="Your AI app">
        {Object.entries(APPS).map(([id, { name, by }]) => (
          <button key={id} aria-pressed={id === chosen} onClick={() => choose(id)}><span className={`app-mark ${id}`}>{id === 'other' ? <Icon name="plug" /> : name[0]}</span><span><b>{name}</b><small>{by}</small></span>{connected(id) && <Badge kind="delivered">Connected</Badge>}</button>
        ))}
      </div>

      <section className={`panel connect-panel ${link && !again ? 'is-linked' : ''}`} key={chosen}>
        {link && !again ? (
          <><span className="big-check"><Icon name="check" /></span><div><h2>{app.name} is connected</h2><p>{link.canChange ? 'It can read your shop and make changes for you.' : 'It can read your shop. To let it make changes, connect it again and choose changes.'}</p></div>
            <div className="buttons"><button className="small" onClick={() => setAgain(true)}>Show the steps</button><button className="main" onClick={() => jobs.current!.scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth' })}>Choose a job</button></div></>
        ) : (
          <>
            <header><h2>Connect {app.name}</h2>{!link && <span className="waiting-app">Waiting for {chosen === 'other' ? 'your app' : app.name}</span>}</header>
            <ol className="connect-steps">
              <li><b>Copy the address of your shop</b><Copy text={ADDRESS} label="Copy address" /></li>
              <li><b>Add it to {chosen === 'other' ? 'your app' : app.name}</b><ul>{app.steps.map((step) => <li key={step}>{step}</li>)}</ul>{app.command && <Copy text={app.command} />}{app.site && <a className="plain" href={app.site} target="_blank" rel="noopener noreferrer"><Icon name="open" />Open {app.name}</a>}<small>{app.note} Menu names can change.</small></li>
              <li><b>{actor.id === GUEST.id ? 'Press Connect' : 'Log in and say what it may do'}</b><p>A page of this shop opens. {actor.id === GUEST.id ? 'No password is needed. Choose “look” or “make changes”, then press “Connect”.' : `If it says “demo”, open “I am the owner or on the team”. Type ${actor.role === 'owner' ? 'your dashboard password' : 'your login code'}, then choose “look” or “make changes”.`}</p></li>
              <li><b>Come back here</b><p>This page notices by itself when the app is connected.</p></li>
            </ol>
          </>
        )}
      </section>

      <section ref={jobs} className="jobs">
        <header><div><h2>What should it do?</h2><p>{link ? `Choose a job. ${app.name} gets the words, and knows the steps.` : 'These jobs work as soon as your app is connected.'}</p></div>
          <Tabs label="Jobs for" options={[['', 'All', skills.length], ...areas.map((one): [string, string] => [one, AREAS[one]])]} chosen={areas.includes(area as Area) ? area : ''} onChoose={setArea} /></header>
        <div className="cards">
          {shown.map((skill) => (
            <article className="panel skill" key={skill.id}>
              <header><span>{AREAS[skill.area]}</span>{skill.changes ? <Badge kind="needs_ops">Makes changes</Badge> : <Badge kind="delivered">Only reads</Badge>}</header>
              <h2>{skill.title}</h2><p className="quote">“{skill.ask}”</p>
              <div className="buttons">{link && app.site ? <OpenButton app={app} text={say(skill)} className="small strong" /> : <Do className="small" action={() => navigator.clipboard.writeText(say(skill))} done="Copied. Paste it in your AI app."><Icon name="copy" />Copy the words</Do>}<a className="link" href={`#/ai/${skill.id}`}>See the steps</a></div>
            </article>
          ))}
        </div>
      </section>

      <div className="two">
        <section className="panel">
          <header><h2>Connected apps</h2></header>
          {!data.length ? <div className="nothing"><Icon name="plug" /><b>No app yet</b><p>Follow the steps above.</p></div> : (
            <ul className="rows">{data.map((one) => (
              <li key={one.id}><Icon name="spark" /><span>{one.name}<small>{one.person ?? 'Owner'} · {one.host} · {when(one.at)}</small></span>{one.contacts && <Badge kind="needs_ops">Reads contacts</Badge>}<Badge kind={one.canChange ? 'packed' : 'none'}>{one.canChange ? 'Can make changes' : 'Only looks'}</Badge>
                <Do className="small" action={async () => { await api(`ops/connections/${encodeURIComponent(one.id)}`, 'DELETE'); await reload(); }} done="Disconnected.">Disconnect</Do></li>
            ))}</ul>
          )}
        </section>
        <section className="panel can">
          <header><h2>What it may do</h2></header>
          <ul className="yes"><li>Read everything your role shows you: orders, stock{actor.role !== 'orders' && ', sales, profit, campaigns'} and tasks.</li><li>{actor.role === 'viewer' ? 'It only reads. Like you, it cannot change anything.' : <>With your yes: {actor.role === 'orders' ? 'pack orders, write notes and answer customers.' : 'create and approve campaigns, change prices and stock, pack and assign orders, answer customers.'}</>}</li></ul>
          <ul className="no"><li>It gets no customer names, phone numbers or addresses that we recognise, because the company behind the app receives what it reads. Only an app marked “Reads contacts” does.</li><li>It cannot add people to the team, link WhatsApp or see a password.</li></ul>
        </section>
      </div>
      {job && <Job skill={job} app={app} onClose={close} />}
    </>
  );
}
