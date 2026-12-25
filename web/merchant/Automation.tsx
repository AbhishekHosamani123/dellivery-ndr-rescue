import { pageFor } from './nav';
import { PageTitle } from './ui';

export function Automation({ argument: _argument }: { argument: string }) {
  const { label, about } = pageFor('automation');
  return <PageTitle title={label} about={about} />;
}
