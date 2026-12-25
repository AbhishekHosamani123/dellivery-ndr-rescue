import { pageFor } from './nav';
import { PageTitle } from './ui';

export function Together({ argument: _argument }: { argument: string }) {
  const { label, about } = pageFor('products/together');
  return <PageTitle title={label} about={about} />;
}
