/** A rule as one sentence. Its numbers can be changed in place. */

import { useState, type ReactNode } from 'react';
import { RULES, type RuleId, type Settings } from '../../src/rules';
import './automation.css';

/** A number inside a text. It saves when you press Enter or leave it. */
export function NumberIn({ value, label, disabled, onSave }: { value: number; label: string; disabled?: boolean; onSave: (value: number) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  const shown = typed ?? value.toLocaleString('en-IN');
  function save() {
    const wanted = Number(shown.replace(/[,\s]/g, '') || NaN);
    if (typed !== null && wanted !== value) onSave(wanted);
    setTyped(null);
  }
  return <input className="au-number" inputMode="numeric" size={Math.max(1, shown.length)} aria-label={label} disabled={disabled} value={shown} onChange={(event) => setTyped(event.target.value)} onBlur={save} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }} />;
}

/** Puts something in the place of each word in {braces}. A sign next to it stays on the same line. */
const fillIn = (text: string, hole: (key: string) => ReactNode) => text.split(/(₹?\{\w+\}[%,.]?)/).map((part, index) => {
  const [before, key, after] = part.split(/[{}]/);
  return key ? <span key={index} className="au-keep">{before}{hole(key)}{after}</span> : part;
});

export function RuleSentence({ id, settings, onSave }: { id: RuleId; settings: Settings; /** Without it, the numbers are only shown. */ onSave?: (settings: Settings) => void }) {
  const hole = (key: string) => (onSave ? <NumberIn value={settings[key]} label={RULES[id].settings[key].label} onSave={(value) => onSave({ [key]: value })} /> : <b>{settings[key].toLocaleString('en-IN')}</b>);
  return <p className="au-sentence">{fillIn(RULES[id].when, hole)} <span className="au-then">{fillIn(RULES[id].then, hole)}</span></p>;
}
