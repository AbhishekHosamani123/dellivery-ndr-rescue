import { pageFor } from './nav';
import { PageTitle } from './ui';

export function ProductHealth({ argument: _argument }: { argument: string }) {
  const { label, about } = pageFor('products/health');
  return <PageTitle title={label} about={about} />;
}
