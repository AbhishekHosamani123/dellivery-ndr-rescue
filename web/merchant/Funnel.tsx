import { pageFor } from './nav';
import { PageTitle } from './ui';

export function Funnel({ argument: _argument }: { argument: string }) {
  const { label, about } = pageFor('insights');
  return <PageTitle title={label} about={about} />;
}
