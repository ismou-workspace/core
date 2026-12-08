import { fillPath } from '@ismou-workspace/contracts';
import {
  CORE_INTERACTION_PATHS,
  ConsentDecisionResultSchema,
  ConsentRequestSchema,
} from '@ismou-workspace/core-contracts';
import { fetchJson } from '@ismou-workspace/web-kit';

export function fetchConsentRequest(uid: string, signal?: AbortSignal) {
  return fetchJson(fillPath(CORE_INTERACTION_PATHS.consentRequest, { uid }), ConsentRequestSchema, {
    signal,
  });
}

/** Allows (`true`) or denies (`false`) the app; the browser goes on to the returned URL. */
export function decideConsent(uid: string, allow: boolean) {
  const path = allow ? CORE_INTERACTION_PATHS.consent : CORE_INTERACTION_PATHS.denial;
  return fetchJson(fillPath(path, { uid }), ConsentDecisionResultSchema, { method: 'POST' });
}
