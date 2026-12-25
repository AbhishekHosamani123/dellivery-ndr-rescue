import { pageFor } from './nav';
import { PageTitle } from './ui';

export function Returns({ argument: _argument }: { argument: string }) {
  const { label, about } = pageFor('returns');
  return <PageTitle title={label} about={about} />;
}
