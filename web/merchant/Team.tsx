/** Who works in the shop, and what each person may do. */

import { useState, type FormEvent } from 'react';
import { ROLES, type Role } from '../../src/roles';
import { api, useLive } from './api';
import { DataTable } from './DataTable';
import { Switch } from './kit';
import { useMe } from './me';
import { Avatar, Badge, Copy, Do, Icon, Loading, PageTitle, toast, when } from './ui';

interface Member { id: string; name: string; role: Role; seen: number | null; open: number }
const CHOICES = (Object.keys(ROLES) as Role[]).filter((role) => role !== 'owner');

/** Off by default. */
function Guests() {
  const { data, reload } = useLive<{ on: boolean }>('guests');
  if (!data) return null;
  const allow = async (on: boolean) => { await api('ops/team/guests', 'PUT', { on }); await reload(); toast(on ? 'Guests can look around now.' : 'Guests cannot get in any more.'); };
  return (
    <section className="panel">
      <h2>Guests</h2>
      <Switch on={data.on} onChange={allow} label="Let anyone look around without a login" />
      <p className="muted">They see the numbers, orders and campaigns, but no customer names, phone numbers or addresses, and they cannot change anything. Good for showing your shop to somebody.</p>
    </section>
  );
}

export function Team() {
  const { can } = useMe();
  const isOwner = can('POST', '/team');
  const { data, error, reload } = useLive<Member[]>('ops/team');
  const [made, setMade] = useState<{ name: string; code: string } | null>(null);
  const [leaving, setLeaving] = useState('');
  if (!data) return <Loading error={error} />;
  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const name = String(new FormData(form).get('name')).trim();
    try {
      const { code } = await api<{ code: string }>('ops/team', 'POST', { name, role: new FormData(form).get('role') });
      setMade({ name, code });
      form.reset();
      await reload();
    } catch (problem) { toast((problem as Error).message, true); }
  }
  return (
    <>
      <PageTitle title="Team" about="Everyone gets their own login, and sees only what their work needs." />
      {isOwner && (
        <section className="panel add-person">
          <h2>Add someone</h2>
          <form onSubmit={add}><label>Name<input name="name" required maxLength={40} placeholder="Priya" autoComplete="off" /></label><label>Role<select name="role" defaultValue="orders">{CHOICES.map((role) => <option key={role} value={role}>{ROLES[role].name}</option>)}</select></label><button className="main"><Icon name="plus" />Make a login</button></form>
          {made && <div className="new-code" role="status"><p><b>Login code for {made.name}.</b> Give it to them now. It is shown only once.</p><Copy text={made.code} /><p className="muted">They open {location.host}/console and type it in the password box.</p><button className="link" onClick={() => setMade(null)}>I have given it to them</button></div>}
        </section>
      )}
      <DataTable name="team" rows={data} id={(one) => one.id} empty="Nobody yet." tools={<h2>People</h2>} columns={[
        { key: 'name', label: 'Name', value: (one) => one.name, cell: (one) => <div className="cell"><Avatar name={one.name} /><b>{one.name}</b></div> },
        { key: 'role', label: 'Role', value: (one) => ROLES[one.role].name, cell: (one) => (isOwner && one.role !== 'owner' ? <select aria-label={`Role of ${one.name}`} value={one.role} onChange={async (event) => { try { await api(`ops/team/${one.id}`, 'PUT', { role: event.target.value }); await reload(); toast('Saved. It counts at once.'); } catch (problem) { toast((problem as Error).message, true); } }}>{CHOICES.map((role) => <option key={role} value={role}>{ROLES[role].name}</option>)}</select> : <Badge kind="none">{ROLES[one.role].name}</Badge>) },
        { key: 'open', label: 'Open orders', right: true, value: (one) => one.open, cell: (one) => one.open },
        { key: 'seen', label: 'Last here', value: (one) => one.seen ?? 0, cell: (one) => (one.seen ? when(one.seen) : 'Never') },
        ...(isOwner ? [{ key: 'remove', label: 'Login', cell: (one: Member) => one.role !== 'owner' && (leaving === one.id ? <span className="buttons"><Do className="small danger" action={async () => { await api(`ops/team/${one.id}`, 'DELETE'); setLeaving(''); await reload(); }} done="Removed. The login no longer works.">Yes, remove</Do><button className="link" onClick={() => setLeaving('')}>Keep</button></span> : <button className="link" onClick={() => setLeaving(one.id)}>Remove</button>) }] : []),
      ]} />
      {isOwner && <Guests />}
      <div className="cards roles">{(Object.keys(ROLES) as Role[]).map((role) => <section className="panel" key={role}><h2>{ROLES[role].name}</h2><p>{ROLES[role].about}</p></section>)}</div>
    </>
  );
}
