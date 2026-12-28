import { CORE_PROTOCOL_PATHS } from '@ismou-workspace/contracts';
import { navigateToUrl } from '@ismou-workspace/web-kit';
import { useMutation } from '@tanstack/react-query';
import { signOut } from '../api/sessions.api';

/**
 * Signs out of the core, then of every app the browser signed in to (the authorization server's
 * end of session, which ends on the sign-in page): no data of the account stays in memory.
 */
export function useSignOut() {
  return useMutation({
    mutationFn: signOut,
    onSuccess: () => navigateToUrl(CORE_PROTOCOL_PATHS.endSession),
  });
}
