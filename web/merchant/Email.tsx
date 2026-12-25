import { pageFor } from './nav';
import { PageTitle } from './ui';

export function Email({ argument: _argument }: { argument: string }) {
  const { label, about } = pageFor('email');
  return <PageTitle title={label} about={about} />;
}
