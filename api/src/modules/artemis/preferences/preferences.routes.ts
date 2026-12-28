import { ARTEMIS_API_PATHS, type Preferences } from '@ismou-workspace/artemis-contracts';
import { Hono } from 'hono';
import type { ArtemisPlatform as Platform } from '../platform';
import type { PreferencesService } from './preferences.service';

export interface PreferencesRoutesOptions {
  preferencesService: PreferencesService;
  requirePermissions: Platform['requirePermissions'];
}

/** The signed-in account's own preferences, which its thread reads; the settings pages set them. */
export function createPreferencesRoutes({
  preferencesService,
  requirePermissions,
}: PreferencesRoutesOptions) {
  return new Hono().get(ARTEMIS_API_PATHS.preferences, requirePermissions(), (context) =>
    context.json(preferencesService.get(context.get('current').account.id) satisfies Preferences),
  );
}
