import { pageFor } from './nav';
import { PageTitle } from './ui';

export function Briefing({ argument: _argument }: { argument: string }) {
  const { label, about } = pageFor('briefing');
  return <PageTitle title={label} about={about} />;
}
