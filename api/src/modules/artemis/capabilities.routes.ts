import { ARTEMIS_API_PATHS, type Capabilities } from '@ismou-workspace/artemis-contracts';
import { Hono } from 'hono';
import type { ArtemisPlatform as Platform } from './platform';

export interface CapabilitiesRoutesOptions {
  capabilities: () => Capabilities;
  requirePermissions: Platform['requirePermissions'];
}

/** What every account learns of the outside services: which of them it can use. */
export function createCapabilitiesRoutes({
  capabilities,
  requirePermissions,
}: CapabilitiesRoutesOptions) {
  return new Hono().get(ARTEMIS_API_PATHS.capabilities, requirePermissions(), (context) =>
    context.json(capabilities() satisfies Capabilities),
  );
}
