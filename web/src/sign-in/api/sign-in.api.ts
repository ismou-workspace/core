import {
  CORE_WEB_API_PATHS,
  CurrentAccountResponseSchema,
  INVITATION_PARAM,
  type RegistrationInput,
  RegistrationPolicySchema,
  type SignInInput,
} from '@ismou-workspace/core-contracts';
import { fetchJson } from '@ismou-workspace/web-kit';

export function signIn(input: SignInInput) {
  return fetchJson(CORE_WEB_API_PATHS.sessions, CurrentAccountResponseSchema, {
    method: 'POST',
    body: input,
  });
}

export function register(input: RegistrationInput) {
  return fetchJson(CORE_WEB_API_PATHS.registrations, CurrentAccountResponseSchema, {
    method: 'POST',
    body: input,
  });
}

/** Whether accounts are created now (setting up, open, by invitation), and `invitation`'s state. */
export function fetchRegistrationPolicy(invitation: string | undefined, signal?: AbortSignal) {
  const query = invitation ? `?${new URLSearchParams({ [INVITATION_PARAM]: invitation })}` : '';
  return fetchJson(`${CORE_WEB_API_PATHS.registrationPolicy}${query}`, RegistrationPolicySchema, {
    signal,
  });
}
