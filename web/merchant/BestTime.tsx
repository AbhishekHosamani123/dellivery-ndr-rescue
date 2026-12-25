/** The hours and days on which shoppers visit and buy, as a map of one week. */

import { useState, type KeyboardEvent } from 'react';
import { percent, type timeReport } from '../../src/insights';
import { useLive } from './api';
import './insights.css';
import { Empty, Note } from './kit';
import { useMe } from './me';
import { pageFor } from './nav';
import { Loading, PageTitle, Tabs } from './ui';

type Report = ReturnType<typeof timeReport> & { samples: boolean };

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const RANKS = ['Best time', 'Second best', 'Third best'];
/** With fewer than this, a few people can change the picture. */
const ENOUGH = 50;

const clock = (hour: number) => `${String(hour % 24).padStart(2, '0')}:00`;
const dateOf = (at: number) => new Date(at).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' });

/** The arrow keys go from square to square. On a phone the map is turned, so that the days are columns. */
function move(event: KeyboardEvent<HTMLElement>) {
  const step = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] }[event.key];
  if (!step) return;
  event.preventDefault();
  if (matchMedia('(max-width: 700px)').matches) step.reverse();
  const [day, hour] = (event.target as HTMLElement).dataset.square!.split('-').map(Number);
  event.currentTarget.querySelector<HTMLElement>(`[data-square="${(day + step[0] + 7) % 7}-${(hour + step[1] + 24) % 24}"]`)!.focus();
}

export function BestTime() {
  const [chosen, setChosen] = useState('orders');
  const [days, setDays] = useState('84');
  const [square, setSquare] = useState<[day: number, hour: number] | null>(null);
  const { data, error } = useLive<Report>(`ops/insights/time?what=${chosen}&days=${days}`);
  const { can } = useMe();
  const { label, about } = pageFor('insights/time');
  if (!data) return <Loading error={error} />;
  const { what, total, days: week, best, samples } = data;
  const most = Math.max(...week.flat());
  const amount = (count: number) => `${count.toLocaleString('en-IN')} ${count === 1 ? what.slice(0, -1) : what}`;
  const share = (count: number) => `${percent(count, total).toFixed(1)}% of all`;
  const [day, hour] = square ?? [best[0]?.day ?? 0, best[0]?.hour ?? 0];
  return (
    <>
      <PageTitle title={label} about={about}>
        <Tabs label="What to count" options={[['orders', 'Orders'], ['visits', 'Visits']]} chosen={chosen} onChoose={setChosen} />
        <i className="in-gap" />
        <Tabs label="Time" options={[['28', '4 weeks'], ['84', '12 weeks']]} chosen={days} onChoose={setDays} />
      </PageTitle>
      {!total ? <section className="panel"><Empty icon="clock" title={`No ${what} in this time`}><p>Your best hours show up here after the first ones.</p><a className="main" href="/" target="_blank" rel="noopener">Open the shop</a></Empty></section> : <>
        {total < ENOUGH && <div className="in-advice"><Note tone="warn" icon="alert" title={`Only ${amount(total)} so far`}><p>A few people can still change this picture. Wait until you have about {ENOUGH}.</p></Note></div>}
        <ol className="three in-best">
          {best.map((one, index) => (
            <li className="panel" key={one.day} onMouseEnter={() => setSquare([one.day, one.hour])} onMouseLeave={() => setSquare(null)}>
              <span><i className="in-rank">{index + 1}</i>{RANKS[index]}</span>
              <h2>{WEEKDAYS[one.day]}, {clock(one.hour)} to {clock(one.hour + 2)}</h2>
              <p className="muted">{amount(one.count)}, {share(one.count)}. Next on {dateOf(one.next)}.</p>
              {can('POST', '/campaigns') && <a className={index ? 'plain' : 'main'} href="#/campaigns">Plan an offer for {WEEKDAYS[one.day]} {clock(one.hour)}</a>}
            </li>
          ))}
        </ol>
        <section className="panel">
          <header>
            <p className="in-read" aria-hidden="true"><b>{WEEKDAYS[day]}, {clock(hour)} to {clock(hour + 1)}</b> {amount(week[day][hour])}, {share(week[day][hour])}</p>
            <p className="in-legend">None{[0, 1, 2, 3, 4, 5].map((level) => <i key={level} data-level={level} />)}Most</p>
          </header>
          <div className="in-week" role="grid" aria-label={`${what === 'orders' ? 'Orders' : 'Visits'} by day and hour`} onKeyDown={move} onMouseLeave={() => setSquare(null)}>
            <div role="row"><span role="columnheader" aria-label="Day" />{week[0].map((_, at) => <span key={at} role="columnheader" aria-label={clock(at)}>{at % 3 ? '' : clock(at)}</span>)}</div>
            {week.map((hours, row) => (
              <div key={row} role="row"><b role="rowheader" aria-label={WEEKDAYS[row]}>{WEEKDAYS[row].slice(0, 3)}</b>
                {hours.map((count, at) => {
                  const place = best.findIndex((one) => one.day === row && (one.hour === at || one.hour + 1 === at));
                  return (
                    <i key={at} role="gridcell" aria-label={`${WEEKDAYS[row]} ${clock(at)}, ${amount(count)}`} tabIndex={row === day && at === hour ? 0 : -1} className={place < 0 ? '' : 'is-best'}
                      data-square={`${row}-${at}`} data-level={Math.ceil((count / most) * 5)} onMouseEnter={() => setSquare([row, at])} onFocus={() => setSquare([row, at])}>{best[place]?.hour === at && <span className="in-rank">{place + 1}</span>}</i>
                  );
                })}
              </div>
            ))}
          </div>
          <p className="muted">Each square is one hour, in Indian time. Send an offer shortly before a dark one.</p>
        </section>
      </>}
      {samples && <p className="samples">Made-up sample {what === 'orders' ? 'orders' : 'shoppers'} are included.</p>}
    </>
  );
}
