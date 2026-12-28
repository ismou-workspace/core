import type { CORE_PERMISSIONS } from '@ismou-workspace/contracts';
import { useSharedMessages } from '@ismou-workspace/translations/react';
import { PageState } from '@ismou-workspace/ui';
import { ApiError, useTranslator } from '@ismou-workspace/web-kit';
import { useLocation, useNavigate } from 'react-router';
import { CORE_WEB_PATHS } from '../../../app.paths';
import { withReturnTo } from '../../../shared/session/return-to';
import { useMessages } from '../../../translations';

/** Why a page has nothing to show. */
export type SettingsStateOf =
  | { kind: 'loading' | 'notFound' | 'signedOut' }
  | { kind: 'broken'; onRetry: () => void }
  | { kind: 'silent'; app: string; onRetry: () => void }
  | { kind: 'openFirst'; app: string; url: string | undefined }
  | { kind: 'noRight'; right: (typeof CORE_PERMISSIONS)[number] };

/** What a page reading the list of apps shows until it has it. */
export function SettingsIndexState({
  query,
}: {
  query: { error: unknown; isPending: boolean; refetch: () => unknown };
}) {
  if (query.isPending) return <SettingsState state={{ kind: 'loading' }} />;
  if (query.error instanceof ApiError && query.error.status === 401) {
    return <SettingsState state={{ kind: 'signedOut' }} />;
  }
  return <SettingsState state={{ kind: 'broken', onRetry: () => void query.refetch() }} />;
}

/** The states every page of Settings shares, in their words. */
export function SettingsState({ state }: { state: SettingsStateOf }) {
  const t = useMessages().frame;
  const shared = useSharedMessages().common;
  const translator = useTranslator();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  switch (state.kind) {
    case 'loading':
      return <PageState state="loading" title={t.loading} />;
    case 'notFound':
      return (
        <PageState
          state="notFound"
          title={t.notFound}
          text={t.notFoundText}
          action={{
            label: t.backToSettings,
            onAct: () => void navigate(CORE_WEB_PATHS.settings),
          }}
        />
      );
    case 'broken':
      return (
        <PageState
          state="broken"
          title={t.broken}
          text={t.brokenText}
          action={{ label: shared.retry, onAct: state.onRetry }}
        />
      );
    case 'silent':
      return (
        <PageState
          state="broken"
          title={t.silent(state.app)}
          text={t.silentText}
          action={{ label: shared.retry, onAct: state.onRetry }}
        />
      );
    case 'openFirst': {
      const { url } = state;
      return (
        <PageState
          state="forbidden"
          title={t.openFirst(state.app)}
          text={t.openFirstText}
          {...(url && {
            action: { label: t.open(state.app), onAct: () => window.location.assign(url) },
          })}
        />
      );
    }
    case 'noRight':
      return (
        <PageState
          state="forbidden"
          title={t.noRight}
          text={t.noRightText(translator.permissionLabel(state.right))}
        />
      );
    case 'signedOut':
      return (
        <PageState
          state="sessionOver"
          title={t.signedOut}
          text={t.signedOutText}
          action={{
            label: t.signIn,
            onAct: () => void navigate(withReturnTo(CORE_WEB_PATHS.signIn, `${pathname}${search}`)),
          }}
        />
      );
  }
}
