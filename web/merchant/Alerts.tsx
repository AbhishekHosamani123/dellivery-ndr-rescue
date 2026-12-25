import { pageFor } from './nav';
import { PageTitle } from './ui';

export function Alerts({ argument: _argument }: { argument: string }) {
  const { label, about } = pageFor('alerts');
  return <PageTitle title={label} about={about} />;
}
