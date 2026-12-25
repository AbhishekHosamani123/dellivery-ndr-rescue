import { pageFor } from './nav';
import { PageTitle } from './ui';

export function Inbox({ argument: _argument }: { argument: string }) {
  const { label, about } = pageFor('inbox');
  return <PageTitle title={label} about={about} />;
}
