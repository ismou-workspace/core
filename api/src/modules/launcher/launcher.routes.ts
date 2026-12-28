import { CORE_API_PATHS, type Launcher } from '@ismou-workspace/contracts';
import { Hono } from 'hono';
import type { RequireAccount } from '../sessions/require-account.middleware';
import type { LauncherService } from './launcher.service';

export interface LauncherRoutesOptions {
  launcherService: LauncherService;
  requireAccount: RequireAccount;
}

export function createLauncherRoutes({ launcherService, requireAccount }: LauncherRoutesOptions) {
  return new Hono().get(CORE_API_PATHS.launcher, requireAccount(), (context) => {
    context.header('Cache-Control', 'no-store');
    return context.json(launcherService.build(context.get('current')) satisfies Launcher);
  });
}
