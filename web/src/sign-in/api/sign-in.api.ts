import { appTransport, readApiError } from '@ismou-workspace/app-client';
import { fillPath } from '@ismou-workspace/contracts';
import {
  CORE_INTERACTION_PATHS,
  CORE_WEB_API_PATHS,
  ConsentDecisionResultSchema,
  ConsentRequestSchema,
  CurrentAccountResponseSchema,
  INVITATION_PARAM,
  PASSWORD_RESET_API_PATHS,
  PasswordResetInfoSchema,
  type PasswordResetInput,
  type RegistrationInput,
  RegistrationPolicySchema,
  type SignInInput,
} from '@ismou-workspace/core-contracts';
import { fetchJson } from '@ismou-workspace/web-kit';

export function fetchRegistrationPolicy(invitation: string | null, signal?: AbortSignal) {
  const query = invitation ? `?${new URLSearchParams({ [INVITATION_PARAM]: invitation })}` : '';
  return fetchJson(`${CORE_WEB_API_PATHS.registrationPolicy}${query}`, RegistrationPolicySchema, {
    signal,
  });
}

/** Refused for too many tries: how long to wait. */
export class TooManyTries extends Error {
  override readonly name = 'TooManyTries';
  readonly minutes: number;

  constructor(minutes: number) {
    super('Too many tries.');
    this.minutes = minutes;
  }
}

/** Signing in reads `Retry-After`, which `fetchJson` doesn't keep. */
export async function signIn(input: SignInInput) {
  const response = await appTransport().fetch(CORE_WEB_API_PATHS.sessions, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (response.status === 429) {
    const seconds = Number(response.headers.get('retry-after')) || 60;
    throw new TooManyTries(Math.ceil(seconds / 60));
  }
  if (!response.ok) throw await readApiError(response);
  return CurrentAccountResponseSchema.parse(await response.json());
}

export function register(input: RegistrationInput) {
  return fetchJson(CORE_WEB_API_PATHS.registrations, CurrentAccountResponseSchema, {
    method: 'POST',
    body: input,
  });
}

export function lookUpReset(token: string, signal?: AbortSignal) {
  return fetchJson(PASSWORD_RESET_API_PATHS.lookup, PasswordResetInfoSchema, {
    method: 'POST',
    body: { token },
    signal,
  });
}

export function completeReset(input: PasswordResetInput) {
  return fetchJson(PASSWORD_RESET_API_PATHS.completion, CurrentAccountResponseSchema, {
    method: 'POST',
    body: input,
  });
}

export function fetchConsentRequest(uid: string, signal?: AbortSignal) {
  return fetchJson(fillPath(CORE_INTERACTION_PATHS.consentRequest, { uid }), ConsentRequestSchema, {
    signal,
  });
}

/** Allows (`true`) or denies the app; the browser goes on to the returned URL. */
export function decideConsent(uid: string, allow: boolean) {
  const path = allow ? CORE_INTERACTION_PATHS.consent : CORE_INTERACTION_PATHS.denial;
  return fetchJson(fillPath(path, { uid }), ConsentDecisionResultSchema, { method: 'POST' });
}
