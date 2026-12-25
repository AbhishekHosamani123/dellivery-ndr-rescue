import { pageFor } from './nav';
import { PageTitle } from './ui';

export function SalesDip({ argument: _argument }: { argument: string }) {
  const { label, about } = pageFor('dip');
  return <PageTitle title={label} about={about} />;
}
