import { pageFor } from './nav';
import { PageTitle } from './ui';

export function Festivals({ argument: _argument }: { argument: string }) {
  const { label, about } = pageFor('festivals');
  return <PageTitle title={label} about={about} />;
}
