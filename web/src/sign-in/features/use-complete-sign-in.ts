import type { CurrentAccountResponse } from '@ismou-workspace/core-contracts';
import { navigateToUrl } from '@ismou-workspace/web-kit';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { CORE_WEB_PATHS } from '../../app.paths';
import { useReturnTo } from '../../shared/session/return-to';
import { CURRENT_SESSION_QUERY_KEY } from '../../shared/session/use-current-session';

/**
 * Once signed in, goes back where the flow started. The return path may be a server route
 * (an OIDC interaction, the enroll page of another flow), hence a full navigation.
 */
export function useCompleteSignIn() {
  const returnTo = useReturnTo();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  return (response: CurrentAccountResponse) => {
    queryClient.setQueryData(CURRENT_SESSION_QUERY_KEY, response);
    if (returnTo === null) {
      navigate(CORE_WEB_PATHS.home, { replace: true });
    } else {
      navigateToUrl(returnTo);
    }
  };
}
