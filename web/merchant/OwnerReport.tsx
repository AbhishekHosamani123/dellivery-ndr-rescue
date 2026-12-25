/** The owner report: the whole shop as a printed report. It is loaded once, so nothing moves while someone reads it. */

import { useEffect, useState } from 'react';
import { dayWord } from '../../src/figures';
import { show, type Chapter, type Figure, type OwnerReport as Report, type Table } from '../../src/insight-report';
import { api, useLive } from './api';
import { Modal, Note, usePeriod } from './kit';
import { useMe } from './me';
import { pageFor } from './nav';
import { ReportChart } from './report-charts';
import type { Range } from './ranges';
import { Change, Do, Icon, Loading, PageTitle, Tabs, toast } from './ui';
import './owner-report.css';

interface Plan { every: 'week' | 'month' | null; next: number | null; email: string | null }

const full = (date: string) => dayWord(date, { day: 'numeric', month: 'long', year: 'numeric' });
/** "26 November to 25 December 2026" */
const period = ({ from, to }: { from: string; to: string }) => `${from.slice(0, 4) === to.slice(0, 4) ? dayWord(from) : full(from)} to ${full(to)}`;
const time = (at: number) => new Date(at).toLocaleString('en-IN', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

/** The first sentence says it, and the rest explains it. */
function Said({ text }: { text: string }) {
  const end = text.search(/(?<=\.)\s(?=[A-Z₹\d])/);
  return end < 0 ? <b>{text}</b> : <><b>{text.slice(0, end)}</b>{text.slice(end)}</>;
}

const FigureTile = ({ figure: { label, value, unit, before, good, note } }: { figure: Figure }) => (
  <li><span>{label}</span><b>{show(value, unit)}</b>{before !== undefined && (before || value ? <Change now={value} before={before} points={unit === 'percent'} good={good} /> : <span className="change">No change</span>)}{note && <small>{note}</small>}</li>
);

const PaperTable = ({ table: { title, columns, rows } }: { table: Table }) => (
  <div className="paper-table">
    <h3>{title}</h3>
    <table className="table">
      <thead><tr>{columns.map(({ label, unit }) => <th key={label} className={unit && 'right'}>{label}</th>)}</tr></thead>
      <tbody>{rows.map((row) => <tr key={String(row[0])}>{row.map((cell, index) => { const { label, unit } = columns[index]; return <td key={label} className={unit && 'right'} data-label={index ? label : undefined}>{cell === null ? '–' : unit ? show(cell as number, unit) : index ? cell : <b>{cell}</b>}</td>; })}</tr>)}</tbody>
    </table>
  </div>
);

function ChapterView({ chapter: { id, title, text, figures = [], charts = [], tables = [] }, number, days }: { chapter: Chapter; number: number; days: number }) {
  return (
    <section id={`paper-${id}`} className="paper-chapter">
      <h2><i>{number}</i>{title}</h2>
      <p className="paper-lead">{text[0]}</p>
      {figures.length > 0 && <ul className="paper-figures">{figures.map((figure) => <FigureTile key={figure.label} figure={figure} />)}</ul>}
      {text.length > 1 && <ul className="paper-text">{text.slice(1).map((one) => <li key={one}>{one}</li>)}</ul>}
      {charts.length > 0 && <div className={`paper-charts ${charts.length === 3 ? 'three-charts' : ''}`}>{charts.map((chart) => <ReportChart key={chart.title} chart={chart} days={days} />)}</div>}
      {tables.map((table) => <PaperTable key={table.title} table={table} />)}
    </section>
  );
}

const EVERY: [string, string][] = [['never', 'Not at all'], ['week', 'Every Monday'], ['month', 'On the 1st']];

function ByEmail({ range, name, onClose }: { range: Range; name: string; onClose: () => void }) {
  const { data: plan, error, reload } = useLive<Plan>('ops/owner-report/plan');
  const choose = (every: string) => api('ops/owner-report/plan', 'PUT', { every: every === 'never' ? null : every }).then(reload, (problem: Error) => toast(problem.message, true));
  return (
    <Modal title="Get this report by email" onClose={onClose}>
      {!plan ? <Loading error={error} /> : !plan.email ? (
        <Note tone="warn" icon="mail" title="Your email is not connected yet"><p>Connect it once on the page <a href="#/email">Email</a>. After that, the shop can send you this report, now or every week. It goes only to your own address.</p></Note>
      ) : (
        <div className="paper-mail">
          <div><h3>Now</h3><p className="muted">{name}, to {plan.email}.</p><Do className="main" action={() => api('ops/owner-report/email', 'POST', range)} done="The report is on its way to you."><Icon name="mail" />Send it now</Do></div>
          <div><h3>By itself</h3><p className="muted">Every Monday you get the last 7 days. On the 1st you get the last 30 days.</p><Tabs label="How often" options={EVERY} chosen={plan.every ?? 'never'} onChoose={choose} />{plan.next && <p className="paper-next"><Icon name="clock" />The next one goes out on {time(plan.next)}.</p>}</div>
        </div>
      )}
    </Modal>
  );
}

/** Marks the chapter that is being read. */
function useReading(report: Report | undefined): string {
  const [reading, setReading] = useState('top');
  useEffect(() => {
    const seen = new IntersectionObserver((entries) => entries.forEach(({ isIntersecting, target }) => isIntersecting && setReading(target.id.replace('paper-', ''))), { rootMargin: '-130px 0px -70% 0px' });
    document.querySelectorAll('.paper section[id]').forEach((section) => seen.observe(section));
    return () => seen.disconnect();
  }, [report]);
  return reading;
}
const jump = (id: string) => document.getElementById(`paper-${id}`)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });

export function OwnerReport({ argument }: { argument: string }) {
  const { label, about } = pageFor('reports/owner');
  const { can } = useMe();
  const chosen = usePeriod();
  const { days } = chosen;
  const [report, setReport] = useState<Report>();
  const [error, setError] = useState('');
  const [mailing, setMailing] = useState(false);
  const reading = useReading(report);
  useEffect(() => {
    let wanted = true;
    api<Report>(`ops/owner-report?${chosen.query}`).then((made) => { if (wanted) { setReport(made); setError(''); } }, (problem: Error) => wanted && setError(problem.message));
    return () => { wanted = false; };
  }, [chosen.query]);
  useEffect(() => { if (report && argument) jump(argument); }, [argument, !report]);

  if (!report) return <Loading error={error} />;
  /** The browser offers the title of the page as the name of the file. */
  function print() {
    const before = document.title;
    document.title = `Shop report, ${period(report!)}`;
    window.print();
    document.title = before;
  }
  const contents = [['top', 'The most important'], ...report.chapters.map(({ id, title }) => [id, title]), ['steps', 'What to do next']];
  return (
    <>
      <PageTitle title={label} about={about}>
        {chosen.picker}
        {can('POST', '/owner-report') && <button className="plain" onClick={() => setMailing(true)}><Icon name="mail" />Get it by email</button>}
        <button className="main" onClick={print}><Icon name="download" />Save as PDF</button>
      </PageTitle>
      {error && <p className="problem" role="alert">{error}</p>}
      <div className="paper-desk">
        <nav className="paper-contents" aria-label="Chapters">{contents.map(([id, title]) => <a key={id} href={`#/reports/owner/${id}`} aria-current={id === reading ? 'true' : undefined} onClick={() => jump(id)}>{title}</a>)}</nav>
        <article className="paper" key={report.days}>
          <header className="paper-cover">
            <p>Owner report</p>
            <h1>{report.shop}</h1>
            <h2>{period(report)}</h2>
            <dl><div><dt>Compared with</dt><dd>{period(report.before)}</dd></div><div><dt>Made on</dt><dd>{time(report.made)}. Today counts up to then.</dd></div></dl>
            {report.note && <Note tone="warn" icon="alert">{report.note}</Note>}
          </header>
          <section id="paper-top" className="paper-top">
            <h2>The most important</h2>
            <ol>{report.top.map(({ text, tone, chapter }) => <li key={chapter} className={tone}><p><Said text={text} /></p><a href={`#/reports/owner/${chapter}`} onClick={() => jump(chapter)}>Read more</a></li>)}</ol>
          </section>
          <section className="paper-index"><h2>In this report</h2><ol>{contents.slice(1).map(([id, title]) => <li key={id}>{title}</li>)}</ol></section>
          {report.chapters.map((chapter, index) => <ChapterView key={chapter.id} chapter={chapter} number={index + 1} days={report.days} />)}
          <section id="paper-steps" className="paper-chapter paper-steps">
            <h2><i>{report.chapters.length + 1}</i>What to do next</h2>
            {report.steps.length ? <ol>{report.steps.map(({ id, text, why, rupees, how, link, urgent }) => (
              <li key={id}><div><b>{text}</b>{urgent && <span className="badge failed">Someone waits</span>}<p>{why}</p></div>{rupees ? <p className="paper-worth"><b>{show(rupees, 'rupees')}</b><small>{how}</small></p> : <p className="paper-worth"><small>The figures do not show what it brings.</small></p>}<a className="small" href={`#/${link}`}>Open</a></li>
            ))}</ol> : <p>Nothing stands out. Look again when more orders have come in.</p>}
          </section>
          <footer>
            <h3>How we count</h3>
            <p>Sales are what shoppers paid for the products, after discounts. Delivery and cash fees are not in them. An order that was returned or cancelled brings no sales. Profit is what is left after all costs, as on the page “Profit”. Every figure comes from the orders in this shop.</p>
          </footer>
        </article>
      </div>
      {mailing && <ByEmail range={chosen.range} name={chosen.name} onClose={() => setMailing(false)} />}
    </>
  );
}
