import { pageFor } from './nav';
import { PageTitle } from './ui';

export function OwnerReport({ argument: _argument }: { argument: string }) {
  const { label, about } = pageFor('reports/owner');
  return <PageTitle title={label} about={about} />;
}
