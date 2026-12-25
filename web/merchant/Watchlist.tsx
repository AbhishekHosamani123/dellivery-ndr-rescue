import { pageFor } from './nav';
import { PageTitle } from './ui';

export function Watchlist({ argument: _argument }: { argument: string }) {
  const { label, about } = pageFor('watchlist');
  return <PageTitle title={label} about={about} />;
}
