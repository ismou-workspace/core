import { CORE_UPDATE_API_PATHS, CoreStatusSchema } from '@ismou-workspace/core-contracts';
import { fetchJson } from '@ismou-workspace/web-kit';

/** The core's version and its latest release (`fresh`: its repository read again). */
export function fetchCoreStatus({
  fresh = false,
  signal,
}: {
  fresh?: boolean;
  signal?: AbortSignal;
}) {
  return fetchJson(
    `${CORE_UPDATE_API_PATHS.update}${fresh ? '?fresh=true' : ''}`,
    CoreStatusSchema,
    { signal },
  );
}

/** Updates the core to its latest release: it downloads it, then restarts on it. */
export function updateCore() {
  return fetchJson(CORE_UPDATE_API_PATHS.update, CoreStatusSchema, { method: 'POST' });
}
