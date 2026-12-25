import { useState, type ComponentProps } from 'react';
import { DataTable } from './DataTable';
import './insights.css';

/** A table that starts with ten rows. The style hides the others, so sorting still uses every row. */
export function ShortTable<Row>(props: ComponentProps<typeof DataTable<Row>>) {
  const [all, setAll] = useState(false);
  return (
    <div className={all ? '' : 'in-short'}>
      <DataTable {...props} footer={props.rows.length > 10 && <button className="small" onClick={() => setAll(!all)}>{all ? 'Show ten' : `Show all ${props.rows.length}`}</button>} />
    </div>
  );
}
