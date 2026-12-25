import { pageFor } from './nav';
import { PageTitle } from './ui';

export function BestTime({ argument: _argument }: { argument: string }) {
  const { label, about } = pageFor('insights/time');
  return <PageTitle title={label} about={about} />;
}
