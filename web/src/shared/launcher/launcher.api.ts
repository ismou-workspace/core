import { CORE_API_PATHS, LauncherSchema } from '@ismou-workspace/contracts';
import { fetchJson } from '@ismou-workspace/web-kit';

export function fetchLauncher(signal?: AbortSignal) {
  return fetchJson(CORE_API_PATHS.launcher, LauncherSchema, { signal });
}
