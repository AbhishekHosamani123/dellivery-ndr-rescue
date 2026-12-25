import { pageFor } from './nav';
import { PageTitle } from './ui';

export function Score({ argument: _argument }: { argument: string }) {
  const { label, about } = pageFor('reports/score');
  return <PageTitle title={label} about={about} />;
}
