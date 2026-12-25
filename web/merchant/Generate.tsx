/** One click: the AI prepares a campaign for every group of shoppers that can get an offer. A person approves each one. */

import { useState } from 'react';
import type { Group } from '../../src/growth';
import { LANGUAGES } from '../../src/messages';
import { api } from './api';
import { Empty, Modal } from './kit';
import { GroupSign, offers, persons, type Data } from './offers';
import { go, Icon, Tabs } from './ui';

type Step = 'waiting' | 'writing' | 'ready' | { problem: string };
const SAYS = { waiting: 'Comes next', writing: 'Writing the message', ready: 'Ready for your yes' };

export function Generate({ data, onClose, reload }: { data: Data; onClose: () => void; reload: () => Promise<unknown> }) {
  const [able] = useState(() => data.suggestions.filter(({ ready }) => ready));
  const [chosen, setChosen] = useState(() => able.map(({ group }) => group));
  const [language, setLanguage] = useState('en');
  const [steps, setSteps] = useState<Partial<Record<Group, Step>>>();
  const busy = !!steps && Object.values(steps).some((step) => step === 'waiting' || step === 'writing');
  const made = Object.values(steps ?? {}).filter((step) => step === 'ready').length;

  async function start() {
    const mark = (group: Group, step: Step) => setSteps((old) => ({ ...old, [group]: step }));
    setSteps(Object.fromEntries(chosen.map((group) => [group, 'waiting'])));
    for (const group of chosen) {
      mark(group, 'writing');
      try {
        const { message } = await api<{ message: string }>('ops/campaigns/write', 'POST', { group, language });
        await api('ops/campaigns', 'POST', { group, message, whatsapp: data.whatsapp, email: data.email, days: 3, propose: true });
        mark(group, 'ready');
      } catch (problem) {
        mark(group, { problem: (problem as Error).message });
      }
    }
    await reload();
  }
  const look = () => { onClose(); go('campaigns/approve'); };

  return (
    <Modal title="Generate campaigns" onClose={onClose} footer={<>
      <button className="plain" onClick={onClose}>{steps ? 'Close' : 'Cancel'}</button>
      {made && !busy ? <button className="main" onClick={look}><Icon name="check" />Read and approve {made}</button>
        : <button className="main" disabled={busy || !chosen.length} onClick={start}><Icon name="spark" />{busy ? 'The AI is working' : `Generate ${chosen.length}`}</button>}
    </>}>
      {!able.length ? <Empty icon="check" title="Everyone has an offer already"><p>Nobody gets more than one offer a week. New people show up here by themselves.</p></Empty> : <>
        <p className="muted">The AI writes the message and picks a safe discount for each person. Nothing goes out before you approve it.</p>
        <ul className="rows gen-list">{able.map(({ group, name, ready, least, percent }) => {
          const step = steps?.[group];
          return (
            <li key={group} data-step={typeof step === 'object' ? 'problem' : step}>
              <label>
                {steps ? <span className="gen-sign">{step === 'ready' ? <Icon name="check" /> : <GroupSign group={group} />}</span>
                  : <input type="checkbox" checked={chosen.includes(group)} onChange={({ target }) => setChosen(able.map((one) => one.group).filter((one) => (one === group ? target.checked : chosen.includes(one))))} />}
                <span><b>{name}</b><small>{persons(ready)}, {offers(least, percent)}</small></span>
              </label>
              {step && <span className="gen-step" role="status">{typeof step === 'object' ? step.problem : SAYS[step]}</span>}
            </li>
          );
        })}</ul>
        {!steps && <div className="gen-language"><b>Language</b><Tabs label="Language" options={Object.entries(LANGUAGES)} chosen={language} onChoose={setLanguage} /></div>}
      </>}
    </Modal>
  );
}
