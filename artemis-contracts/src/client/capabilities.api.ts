import { fetchJson } from '@ismou-workspace/app-client';
import { ARTEMIS_API_PATHS, CapabilitiesSchema } from '../index.ts';

export function fetchCapabilities(signal?: AbortSignal) {
  return fetchJson(ARTEMIS_API_PATHS.capabilities, CapabilitiesSchema, { signal });
}
