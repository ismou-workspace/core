import { PageState } from '@ismou-workspace/ui';
import { useMessages } from '../../translations';

/** The server didn't answer. */
export function SilentPage({ onRetry }: { onRetry: () => void }) {
  const t = useMessages().signIn.errors;
  return <PageState state="broken" title={t.silent} action={{ onAct: onRetry }} />;
}
