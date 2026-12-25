import { pageFor } from './nav';
import { PageTitle } from './ui';

export function RepeatBuyers({ argument: _argument }: { argument: string }) {
  const { label, about } = pageFor('customers/repeat');
  return <PageTitle title={label} about={about} />;
}
