import { PageState } from '@ismou-workspace/ui';
import { useEffect } from 'react';
import { useLeave } from './use-leave';

/** A page that only sends its visitor on. */
export function Leave({ to }: { to: string }) {
  const leave = useLeave();
  useEffect(() => leave(to), [leave, to]);
  return <PageState state="loading" />;
}
