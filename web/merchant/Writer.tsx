import { pageFor } from './nav';
import { PageTitle } from './ui';

export function Writer({ argument: _argument }: { argument: string }) {
  const { label, about } = pageFor('products/writer');
  return <PageTitle title={label} about={about} />;
}
