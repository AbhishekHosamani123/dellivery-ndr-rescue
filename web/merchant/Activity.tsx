/** Who changed what, newest first. */

import { useState } from 'react';
import { useLive } from './api';
import { Pages } from './DataTable';
import { useMe } from './me';
import { useSlides } from './motion';
import { Avatar, Icon, Loading, PageTitle, Views } from './ui';

interface Row { id: number; at: number; name: string; app: string | null; text: string; link: string }

export function Activity() {
  const { can } = useMe();
  const [who, setWho] = useState('');
  const [page, setPage] = useState(1);
  const { data, error } = useLive<{ rows: Row[]; total: number; pageSize: number }>(`ops/activity?${new URLSearchParams({ who, page: String(page) })}`);
  const { data: team } = useLive<{ id: string; name: string }[]>(can('GET', '/team') ? 'ops/team' : null);
  const list = useSlides<HTMLUListElement>(data?.rows.map(({ id }) => id).join() ?? '', `${who} ${page}`);
  if (!data) return <Loading error={error} />;
  const day = (at: number) => new Date(at).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
  return (
    <>
      <PageTitle title="Activity" about="Who changed what, and which AI app did it." />
      <div className="workstation">
        <Views chosen={who} onChoose={(id) => { setWho(id); setPage(1); }} groups={[
          { title: 'Show', items: [{ id: '', label: 'Everything' }, { id: 'people', label: 'People', dot: 'new' }, { id: 'ai', label: 'AI apps', dot: 'campaigns' }] },
          ...(team ? [{ title: 'Team', items: team.map(({ id, name }) => ({ id, label: name })) }] : []),
        ]} />
        <section className="panel">
          <ul className="activity" ref={list}>{data.rows.map((row, index) => (
            <li key={row.id} data-slide={row.id}>{(!index || day(data.rows[index - 1].at) !== day(row.at)) && <h3>{day(row.at)}</h3>}
              <a href={`#/${row.link}`}>{row.app ? <span className="avatar ai"><Icon name="spark" /></span> : <Avatar name={row.name} />}<span>{row.text}<small>{row.app ? `${row.app} for ${row.name}` : row.name}</small></span><time>{new Date(row.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</time></a></li>
          ))}</ul>
          {!data.rows.length && <div className="nothing"><Icon name="clock" /><b>Nothing yet</b><p>Every change that you, your team or an AI app makes shows up here.</p></div>}
          {data.total > data.pageSize && <footer><Pages page={page} total={data.total} size={data.pageSize} name="changes" onPage={setPage} /></footer>}
        </section>
      </div>
    </>
  );
}
