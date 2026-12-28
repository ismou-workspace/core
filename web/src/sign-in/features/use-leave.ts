import type { CurrentAccountResponse } from '@ismou-workspace/core-contracts';
import { navigateToUrl } from '@ismou-workspace/web-kit';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { useNavigate } from 'react-router';
import type { ArrivalMessage } from '../../shared/session/arrival';
import { CURRENT_SESSION_QUERY_KEY } from '../../shared/session/use-current-session';

/** Paths the server answers itself: the browser loads them rather than the router. */
const SERVER_PATHS = /^\/(api|oidc|interaction|open|brand|bar)(\/|\?|#|$)/;

/** Goes on to a path of the core, by the router when it is one of its pages. */
export function useLeave() {
  const navigate = useNavigate();
  return useCallback(
    (path: string, arrival?: ArrivalMessage) => {
      if (SERVER_PATHS.test(path)) navigateToUrl(new URL(path, window.location.origin).href);
      else void navigate(path, { replace: true, ...(arrival && { state: { arrival } }) });
    },
    [navigate],
  );
}

/** Once signed in: keeps the session, then goes on with what the arrival says. */
export function useArrive() {
  const queryClient = useQueryClient();
  const leave = useLeave();
  return useCallback(
    (session: CurrentAccountResponse, path: string, arrival?: ArrivalMessage) => {
      leave(path, arrival);
      queryClient.setQueryData(CURRENT_SESSION_QUERY_KEY, session);
    },
    [queryClient, leave],
  );
}
