import { PageState } from '@ismou-workspace/ui';
import { isRouteErrorResponse, useNavigate, useRouteError } from 'react-router';
import { CORE_WEB_PATHS } from '../../app.paths';
import { useMessages } from '../../translations';
import { CoreLocale } from '../session/core-locale-route';

const NOT_FOUND = 404;

function CoreRouteError() {
  const t = useMessages().frame;
  const error = useRouteError();
  const navigate = useNavigate();
  const notFound = isRouteErrorResponse(error) && error.status === NOT_FOUND;
  return (
    <PageState
      state={notFound ? 'notFound' : 'broken'}
      action={{ label: t.backHome, onAct: () => void navigate(CORE_WEB_PATHS.home) }}
    />
  );
}

/** Unknown addresses and unexpected rendering errors, on any page of the core. */
export function ErrorPage() {
  return (
    <CoreLocale>
      <CoreRouteError />
    </CoreLocale>
  );
}
