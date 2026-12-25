import { pageFor } from './nav';
import { PageTitle } from './ui';

export function Memory({ argument: _argument }: { argument: string }) {
  const { label, about } = pageFor('memory');
  return <PageTitle title={label} about={about} />;
}
