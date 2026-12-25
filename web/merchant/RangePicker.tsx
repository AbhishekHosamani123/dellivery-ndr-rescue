/** A button with a panel for choosing days: quick choices beside a calendar. */

import { useId, useRef, useState, type KeyboardEvent, type ToggleEvent } from 'react';
import { istDate, MOST_DAYS } from '../../src/dates';
import { addDays, addMonths, daysIn, dayText, monthDays, monthsBetween, monthText, pick, quickRanges, rangeBefore, rangeText, walk, type Range } from './ranges';
import { Icon } from './ui';

const WEEK = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const GAP = 8;

/** `back` is how many days can be chosen, counted from today. */
export function RangePicker({ value, onChange, back = MOST_DAYS }: { value: Range; onChange: (range: Range) => void; back?: number }) {
  const today = istDate(Date.now());
  const first = addDays(today, 1 - back);
  const id = useId();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<{ from: string; to: string | null }>(value);
  const [day, setDay] = useState(value.to); // Where the arrow keys are.
  const [month, setMonth] = useState(value.to.slice(0, 7)); // The later one of the two on screen.
  const [over, setOver] = useState('');
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  const focusDay = (date: string) => panel.current!.querySelector<HTMLElement>(`[data-day="${date}"]`)?.focus();
  function prepare({ newState }: ToggleEvent<HTMLDivElement>) {
    setOpen(newState === 'open');
    if (newState !== 'open') return;
    setDraft(value);
    setDay(value.to);
    setMonth(value.to.slice(0, 7));
    // It hangs under the button, on the side with more room.
    const { left, right, bottom } = button.current!.getBoundingClientRect();
    const atLeft = left + right < innerWidth;
    Object.assign(panel.current!.style, {
      top: `${bottom + scrollY + GAP}px`, left: atLeft ? `${Math.max(GAP, left)}px` : 'auto', right: atLeft ? 'auto' : `${Math.max(GAP, document.documentElement.clientWidth - right)}px`, transformOrigin: atLeft ? 'top left' : 'top right',
    });
  }
  const close = () => panel.current!.hidePopover();
  const choose = (range: Range) => { onChange(range); close(); };
  function press(event: KeyboardEvent) {
    const next = (event.target as HTMLElement).dataset.day && walk(day, event.key);
    if (!next) return;
    event.preventDefault();
    const to = next < first ? first : next > today ? today : next;
    setDay(to);
    setOver(to);
    if (to.slice(0, 7) > month) setMonth(to.slice(0, 7));
    if (to.slice(0, 7) < addMonths(month, -1)) setMonth(addMonths(to.slice(0, 7), 1));
    requestAnimationFrame(() => focusDay(to));
  }
  const shown = draft.to ? (draft as Range) : (pick(draft, over || draft.from) as Range);
  const count = daysIn(shown);

  return (
    <>
      <button type="button" className="plain range-button" ref={button} popoverTarget={id} aria-expanded={open} aria-haspopup="dialog"><Icon name="calendar" />{rangeText(value, today)}<Icon name="down" /></button>
      <div id={id} popover="auto" className="range" role="dialog" aria-label="Choose the days" ref={panel} onBeforeToggle={prepare} onToggle={({ newState }) => newState === 'open' && focusDay(value.to)}>
        <div className="range-quick">{quickRanges(today).filter(([, { from }]) => from >= first).map(([name, range]) => <button key={name} type="button" aria-pressed={draft.from === range.from && draft.to === range.to} onClick={() => choose(range)}>{name}</button>)}</div>
        <div className="range-days" onKeyDown={press} onPointerLeave={() => setOver('')}>
          {[addMonths(month, -1), month].map((one, place) => (
            <section key={place} aria-label={monthText(one)}>
              <header>
                <button type="button" className="round" aria-label="Month before" disabled={one <= first.slice(0, 7)} onClick={() => setMonth(addMonths(month, -1))}><Icon name="left" /></button>
                <select aria-label={`Month, now ${monthText(one)}`} value={one} onChange={(event) => setMonth(place ? event.target.value : addMonths(event.target.value, 1))}>{monthsBetween(first, place ? today : addMonths(today.slice(0, 7), -1)).map((each) => <option key={each} value={each}>{monthText(each)}</option>)}</select>
                <button type="button" className="round" aria-label="Next month" disabled={one >= today.slice(0, 7)} onClick={() => setMonth(addMonths(month, 1))}><Icon name="right" /></button>
              </header>
              <div className="range-month">
                {WEEK.map((name) => <small key={name} aria-hidden="true">{name}</small>)}
                {monthDays(one).map((date, index) => (date ? (
                  <button key={date} type="button" data-day={date} tabIndex={date === day ? 0 : -1} disabled={date > today || date < first} aria-label={dayText(date)} aria-pressed={date >= shown.from && date <= shown.to} aria-current={date === today ? 'date' : undefined}
                    className={`${date === shown.from ? 'from' : ''} ${date === shown.to ? 'to' : ''}`} onPointerEnter={() => setOver(date)} onClick={() => { setDraft(pick(draft, date)); setDay(date); }}>{Number(date.slice(8))}</button>
                ) : <i key={index} />))}
              </div>
            </section>
          ))}
        </div>
        <footer>
          <span aria-live="polite">{draft.to ? <><b>{count} {count === 1 ? 'day' : 'days'}</b>, compared with {rangeText(rangeBefore(shown), today, false)}</> : 'Now choose the last day'}</span>
          <button type="button" className="small" onClick={close}>Cancel</button>
          <button type="button" className="main" disabled={!draft.to} onClick={() => choose(shown)}>Apply</button>
        </footer>
      </div>
    </>
  );
}

const KEPT = 'report-days';
/** The days that every report page looks at. The choice stays when the merchant opens another page. `back` is for pages that know fewer days. */
export function usePeriod(back = MOST_DAYS) {
  const today = istDate(Date.now());
  const first = addDays(today, 1 - back);
  const [chosen, setChosen] = useState<Range>(() => {
    const [name, from, to] = (sessionStorage.getItem(KEPT) ?? 'Last 30 days').split('|');
    return quickRanges(today).find(([quick]) => quick === name)?.[1] ?? { from, to };
  });
  const last30: Range = { from: addDays(today, -29), to: today };
  const range = chosen.to < first ? last30 : chosen.from < first ? { from: first, to: chosen.to } : chosen;
  function choose(next: Range) {
    const name = quickRanges(today).find(([, { from, to }]) => from === next.from && to === next.to)?.[0];
    sessionStorage.setItem(KEPT, name ?? `|${next.from}|${next.to}`); // A name, because tomorrow the last 30 days are other days.
    setChosen(next);
  }
  return { range, days: daysIn(range), query: `from=${range.from}&to=${range.to}`, name: rangeText(range, today), before: rangeText(rangeBefore(range), today, false), picker: <RangePicker value={range} onChange={choose} back={back} /> };
}
