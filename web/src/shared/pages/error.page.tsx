import { PageState } from '@ismou-workspace/ui';
import { isRouteErrorResponse, useRouteError } from 'react-router';
import { CoreLocale } from '../session/core-locale-route';
import { useGoBack } from './use-go-back';

const NOT_FOUND = 404;

function CoreRouteError() {
  const error = useRouteError();
  const goBack = useGoBack();
  if (isRouteErrorResponse(error) && error.status === NOT_FOUND) {
    return <PageState state="pageNotFound" action={{ onAct: goBack }} />;
  }
  return (
    <PageState
      state="broken"
      action={{ onAct: () => window.location.reload() }}
      secondary={{ onAct: goBack }}
    />
  );
}

/** Unknown addresses and unexpected rendering errors, on the pages outside the signed-in frame. */
export function ErrorPage() {
  return (
    <CoreLocale>
      <CoreRouteError />
    </CoreLocale>
  );
}
