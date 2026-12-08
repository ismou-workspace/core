import { CORE_WEB_API_PATHS, CurrentAccountResponseSchema } from '@ismou-workspace/core-contracts';
import { fetchJson, fetchNoContent } from '@ismou-workspace/web-kit';

export function fetchCurrentSession(signal?: AbortSignal) {
  return fetchJson(CORE_WEB_API_PATHS.currentSession, CurrentAccountResponseSchema, { signal });
}

export function signOut() {
  return fetchNoContent(CORE_WEB_API_PATHS.currentSession, { method: 'DELETE' });
}
