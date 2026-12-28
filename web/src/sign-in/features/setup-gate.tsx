import { PageState } from '@ismou-workspace/ui';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { CORE_WEB_PATHS } from '../../app.paths';
import { useHasPermission } from '../../shared/session/use-current-account';

/** The setup pages are an administrator's of apps. */
export function SetupGate({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  if (!useHasPermission('admin:apps:write')) {
    return (
      <PageState state="forbidden" action={{ onAct: () => void navigate(CORE_WEB_PATHS.home) }} />
    );
  }
  return children;
}
