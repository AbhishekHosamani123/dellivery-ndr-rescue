/** Who buys, who went quiet, and who wants to buy now. The owner and managers also find the contact details here. */

import { useEffect, useState } from 'react';
import { GROUPS, type Group } from '../../src/growth';
import type { Channel } from '../../src/offers';
import { useLive } from './api';
import { CustomerPage, type Contact } from './CustomerPage';
import { DataTable, Pages } from './DataTable';
import { Empty } from './kit';
import { useMe } from './me';
import { day, Interest, Person, phone, Reach } from './offers';
import { Badge, go, Icon, Loading, PageTitle, rupees, Tabs, Views } from './ui';
import './customers.css';

interface Row { id: string; name: string; city: string; sample: boolean; orders: number; spent: number; last: number; group: Group | null; intent: number; channels: Channel[] }
interface List<One> { rows: One[]; total: number; pageSize: number }

const Search = ({ q, label, onChange }: { q: string; label: string; onChange: (q: string) => void }) => <label className="search"><Icon name="search" /><input value={q} onChange={(event) => onChange(event.target.value)} placeholder={label} aria-label={label} /></label>;
const GroupBadge = ({ group }: { group: Group | null }) => (group ? <span className="cus-group"><i className={`dot ${group}`} />{GROUPS[group].name}</span> : <small>Shopping now, or only looked</small>);

function Contacts({ group }: { group: string }) {
  const may = useMe().can('GET', '/contacts');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [group]);
  const { data, error } = useLive<List<Contact>>(may ? `ops/contacts?${new URLSearchParams({ group, q, page: String(page) })}` : null);
  if (!may) return <section className="panel"><Empty icon="user" title="Hidden for your role"><p>Only the owner and managers can see phone numbers, emails and addresses.</p></Empty></section>;
  if (!data) return <Loading error={error} />;
  return (
    <DataTable name="contacts" rows={data.rows} id={({ id }) => id} onOpen={({ id }) => go(`customers/${id}`)} empty="Nobody here left contact details yet."
      tools={<><Search q={q} label="Search a name, phone, email or pincode" onChange={(text) => { setQ(text); setPage(1); }} /><a className="small" href="/api/ops/contacts.csv" download><Icon name="download" />Download all</a></>}
      footer={<Pages page={page} total={data.total} size={data.pageSize} name="contacts" onPage={setPage} />}
      columns={[
        { key: 'name', label: 'Customer', cell: (one) => <Person {...one} /> },
        { key: 'phone', label: 'Phone', cell: (one) => (one.phone ? <span className="cus-number">{phone(one.phone)}</span> : <small>None</small>) },
        { key: 'email', label: 'Email', cell: (one) => <>{one.email ?? <small>None</small>}{one.email && !one.sample && <small>{one.confirmed ? 'Confirmed' : 'Not confirmed yet'}</small>}</> },
        { key: 'address', label: 'Address', cell: (one) => <span className="cus-address">{[one.address, one.city, one.pincode].filter(Boolean).join(', ')}</span> },
        { key: 'offers', label: 'Offers', cell: (one) => (one.offers ? <Badge kind="delivered">Agreed</Badge> : <Badge kind="none">Did not agree</Badge>) },
        { key: 'orders', label: 'Orders', right: true, cell: (one) => one.orders },
        { key: 'group', label: 'Group', extra: true, cell: (one) => <GroupBadge group={one.group} /> },
      ]} />
  );
}

function Everyone({ group }: { group: string }) {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState({ key: 'spent', up: false });
  useEffect(() => setPage(1), [group]);
  const { data, error } = useLive<List<Row>>(`ops/customers?${new URLSearchParams({ group, q, page: String(page), sort: sort.key, up: sort.up ? '1' : '' })}`);
  if (!data) return <Loading error={error} />;
  return (
    <DataTable name="people" rows={data.rows} id={({ id }) => id} onOpen={({ id }) => go(`customers/${id}`)} empty={q ? 'Nobody with this name or city.' : 'Nobody is in this group now.'}
      sort={{ ...sort, keys: ['orders', 'spent', 'last', 'intent'], onSort: (key, up) => { setSort({ key, up }); setPage(1); } }}
      tools={<Search q={q} label="Search a name or city" onChange={(text) => { setQ(text); setPage(1); }} />}
      footer={<Pages page={page} total={data.total} size={data.pageSize} name="customers" onPage={setPage} />}
      columns={[
        { key: 'name', label: 'Customer', cell: (one) => <Person {...one} /> },
        { key: 'group', label: 'Group', cell: (one) => <GroupBadge group={one.group} /> },
        { key: 'orders', label: 'Orders', right: true, cell: (one) => one.orders },
        { key: 'spent', label: 'Spent', right: true, cell: (one) => <b>{rupees(one.spent)}</b> },
        { key: 'last', label: 'Last order', right: true, cell: (one) => (one.last ? day(one.last) : 'Never') },
        { key: 'intent', label: 'Interest', cell: (one) => <Interest score={one.intent} /> },
        { key: 'channels', label: 'Reached in', cell: (one) => <Reach channels={one.channels} /> },
      ]} />
  );
}

/** `argument` is empty, contacts, group/ and a group, or one customer. */
export function Customers({ argument }: { argument: string }) {
  const [first, ...more] = argument.split('/');
  const chosen = first === 'group' ? more[0] : first in GROUPS ? first : '';
  const [group, setGroup] = useState(chosen);
  useEffect(() => setGroup(chosen), [chosen]);
  const mayOffer = useMe().can('POST', '/campaigns');
  const { data: counts } = useLive<{ everyone: number; samples: boolean; groups: Record<Group, number> }>('ops/customers');
  const contacts = first === 'contacts';
  if (first && !contacts && first !== 'group' && !(first in GROUPS)) return <CustomerPage id={first === 'person' ? more[0] : first} />;
  return (
    <>
      <PageTitle title={group ? GROUPS[group as Group].name : 'Customers'} about={group ? GROUPS[group as Group].about : 'Everyone who ordered, or left something in the shop.'}>
        <Tabs label="What to show" chosen={contacts ? 'contacts' : ''} onChoose={(id) => go(id ? 'customers/contacts' : group ? `customers/group/${group}` : 'customers')} options={[['', 'What they do'], ['contacts', 'Contact details']]} />
        {group && mayOffer && <a className="main" href={`#/campaigns/${group}`}><Icon name="megaphone" />Make them an offer</a>}
      </PageTitle>
      <div className="workstation">
        <Views chosen={group} onChoose={(id) => (contacts ? setGroup(id) : go(id ? `customers/group/${id}` : 'customers'))} groups={[
          { title: 'Lists', items: [{ id: '', label: 'Everyone', count: counts?.everyone }] },
          { title: 'Groups', items: (Object.keys(GROUPS) as Group[]).map((id) => ({ id, label: GROUPS[id].name, count: counts?.groups[id], dot: id })) },
        ]} />
        <div>
          {contacts ? <Contacts group={group} /> : <Everyone group={group} />}
          {counts?.samples && <p className="samples">Most people here are made up, so that you can try everything. Nothing is ever sent to them.</p>}
        </div>
      </div>
    </>
  );
}
