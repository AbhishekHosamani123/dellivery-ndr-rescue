import { pageFor } from './nav';
import { PageTitle } from './ui';

export function Cities({ argument: _argument }: { argument: string }) {
  const { label, about } = pageFor('cities');
  return <PageTitle title={label} about={about} />;
}
