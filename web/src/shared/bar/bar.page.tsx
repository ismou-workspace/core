import { useLauncher } from '@ismou-workspace/app-react';
import { useSearchParams } from 'react-router';
import { CoreBar } from '../../core-bar';
import { isFramed, useBarBridge } from './use-bar-bridge';

/** The page apps frame: the bar alone, on nothing. */
export function BarPage() {
  const launcher = useLauncher();
  const host = useBarBridge(launcher.data?.entries);
  const [params] = useSearchParams();
  // Opened as a page where it can't be framed, with what was typed.
  const initialText = isFramed() ? undefined : (params.get('q') ?? undefined);
  return <CoreBar host={host} standalone initialText={initialText} />;
}
