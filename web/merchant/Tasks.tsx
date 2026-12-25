/** Everything that waits for a person. Most tasks disappear by themselves when the work is done. */

import { useState, type FormEvent } from 'react';
import type { Task, TaskKind, TaskList } from '../../src/tasks';
import { istDate } from '../../src/dates';
import { api, useLive } from './api';
import { useMe } from './me';
import { useSlides } from './motion';
import { itemNames, nextStep, rescueText, type Order } from './order';
import { Badge, Do, Drawer, go, Icon, Loading, PageTitle, toast, Views, when, type IconName } from './ui';

const KINDS: Record<TaskKind, [string, IconName]> = { orders: ['Orders', 'box'], chats: ['Customers', 'chat'], team: ['Team tasks', 'tasks'], campaigns: ['Campaigns', 'megaphone'], stock: ['Stock', 'products'], prices: ['Prices', 'money'] };
const SKIPPABLE: TaskKind[] = ['campaigns', 'stock', 'prices'];

/** A customer has answered the agent. Every order gets its own line, because every customer chose their own day. */
function answeredTask(order: Order): Task {
  const day = order.rescue?.agreed.day;
  const again = nextStep(order) === 'shipped';
  return {
    key: `order-${order.id}`, kind: 'orders', title: rescueText(order)!, detail: itemNames(order), evidence: `${order.id} · ${order.name}, ${order.city}`,
    urgent: again && (!day || day <= istDate(Date.now())), link: `orders/${order.id}`,
    act: { label: again ? 'Send out again' : 'Take it back', path: `orders/${order.id}/status`, body: { status: nextStep(order) } },
  };
}

/** The open work of the team, urgent first. */
export function useTasks() {
  const { data, error, reload } = useLive<TaskList>('ops/tasks');
  const failed = useLive<{ rows: Order[] }>('ops/orders?status=failed');
  const answered = failed.data?.rows.filter(nextStep).map(answeredTask) ?? [];
  // The server counts all rescued orders as one task, which these lines replace.
  const open = data && [...answered, ...data.open.filter(({ key }) => key !== 'again')].sort((a, b) => +b.urgent - +a.urgent);
  return { data: data && open && { ...data, open }, error, reload: () => Promise.all([reload(), failed.reload()]) };
}

export function TaskRow({ task, small, skipped, onDone }: { task: Task; small?: boolean; skipped?: boolean; onDone: () => Promise<unknown> }) {
  const { can } = useMe();
  const [name, icon] = KINDS[task.kind];
  const mayFinish = can('POST', '/tasks');
  const skip = (yes: boolean) => async () => { await api(`ops/tasks/${task.key}/skip`, 'POST', { skip: yes }); await onDone(); };
  return (
    <li data-slide={task.key}>
      <span className={`task-icon ${task.kind}`}><Icon name={icon} /></span>
      <div><b>{task.title}</b>{!small && <p>{task.detail}</p>}<small>{task.urgent && <Badge kind="failed">Urgent</Badge>}{!small && <Badge kind="none">{name}</Badge>}<span>{task.evidence}{task.member && ` · For ${task.member}`}{task.due && ` · Until ${new Date(task.due).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`}</span></small></div>
      <div className="buttons">
        {skipped ? mayFinish && <Do className="small" action={skip(false)} done="It is back in the list.">Bring back</Do> : <>
          {!small && mayFinish && SKIPPABLE.includes(task.kind) && !task.key.startsWith('proposal') && <Do className="link quiet" action={skip(true)} done="Hidden for a week.">Skip</Do>}
          {task.kind === 'team' ? mayFinish && <Do className="small" action={async () => { await api(`ops/tasks/${task.key}/done`, 'POST'); await onDone(); }} done="Well done."><Icon name="check" />Done</Do> : <a className="small" href={`#/${task.link}`}>{small ? 'Review' : 'Open'}</a>}
          {!small && task.act && can('POST', `/${task.act.path}`) && <Do className="small strong" action={async () => { await api(`ops/${task.act!.path}`, 'POST', task.act!.body); await onDone(); }} done="Done.">{task.act.label}</Do>}
        </>}
      </div>
    </li>
  );
}

function NewTask({ onClose, onDone }: { onClose: () => void; onDone: () => Promise<unknown> }) {
  const { can } = useMe();
  const { data: team } = useLive<{ id: string; name: string }[]>(can('GET', '/team') ? 'ops/team' : null);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const due = form.get('due');
    try {
      await api('ops/tasks', 'POST', { title: form.get('title'), detail: form.get('detail'), member: form.get('member') || undefined, urgent: form.has('urgent'), due: due ? +new Date(`${due}T18:00`) : undefined });
      await onDone();
      onClose();
      toast('The task is in the list.');
    } catch (problem) { toast((problem as Error).message, true); }
  }
  return (
    <Drawer title="New task" onClose={onClose}>
      <form className="order editor" onSubmit={save}>
        <label>What has to be done?<input name="title" required maxLength={120} placeholder="Call the courier about late pickups" /></label>
        <label>More about it<textarea name="detail" rows={3} maxLength={500} /></label>
        {team && <label>Who does it?<select name="member"><option value="">Anyone</option>{team.map((one) => <option key={one.id} value={one.id}>{one.name}</option>)}</select></label>}
        <label>Until<input type="date" name="due" /></label>
        <fieldset><label><input type="checkbox" name="urgent" />It is urgent</label></fieldset>
        <button className="main">Add the task</button>
      </form>
    </Drawer>
  );
}

/** `argument` is a kind of task, done or skipped. */
export function Tasks({ argument }: { argument: string }) {
  const { can } = useMe();
  const { data, error, reload } = useTasks();
  const [adding, setAdding] = useState(false);
  const shown = !data ? [] : argument === 'skipped' ? data.skipped : argument in KINDS ? data.open.filter(({ kind }) => kind === argument) : data.open;
  const list = useSlides<HTMLUListElement>(shown.map(({ key }) => key).join(), argument);
  if (!data) return <Loading error={error} />;
  const kinds = (Object.keys(KINDS) as TaskKind[]).filter((kind) => data.open.some((task) => task.kind === kind) || argument === kind);
  return (
    <>
      <PageTitle title="Tasks" about="Everything that waits for a person, urgent first.">{can('POST', '/tasks') && <button className="main" onClick={() => setAdding(true)}><Icon name="plus" />New task</button>}</PageTitle>
      <div className="workstation">
        <Views chosen={argument} onChoose={(id) => go(`tasks/${id}`.replace(/\/$/, ''))} groups={[
          { title: 'Status', items: [{ id: '', label: 'Open', count: data.open.length }, { id: 'done', label: 'Done by the team', count: data.done.length, dot: 'delivered' }, { id: 'skipped', label: 'Skipped', count: data.skipped.length, dot: 'cancelled' }] },
          { title: 'Kind of work', items: kinds.map((id) => ({ id, label: KINDS[id][0], count: data.open.filter(({ kind }) => kind === id).length, dot: id })) },
        ]} />
        <section className="panel">
          {argument === 'done' ? (
            <><ul className="rows">{data.done.map((one) => <li key={one.id}><Icon name="check" /><span>{one.title}<small>{one.by} · {when(one.at)}</small></span></li>)}</ul>{!data.done.length && <p className="empty">Nothing yet.</p>}</>
          ) : (
            <><ul className="task-list" ref={list}>{shown.map((task) => <TaskRow key={task.key} task={task} skipped={argument === 'skipped'} onDone={reload} />)}</ul>
              {!shown.length && <div className="nothing"><Icon name="check" /><b>Nothing waits here</b><p>New work shows up by itself.</p></div>}</>
          )}
        </section>
      </div>
      {adding && <NewTask onClose={() => setAdding(false)} onDone={reload} />}
    </>
  );
}
