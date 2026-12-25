import { pageFor } from './nav';
import { PageTitle } from './ui';

export function LiveShoppers({ argument: _argument }: { argument: string }) {
  const { label, about } = pageFor('customers/live');
  return <PageTitle title={label} about={about} />;
}
