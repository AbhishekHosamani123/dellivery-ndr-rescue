import { pageFor } from './nav';
import { PageTitle } from './ui';

export function Searches({ argument: _argument }: { argument: string }) {
  const { label, about } = pageFor('insights/searches');
  return <PageTitle title={label} about={about} />;
}
