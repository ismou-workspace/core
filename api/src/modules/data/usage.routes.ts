import { CORE_API_PATHS, type UsageSummary } from '@ismou-workspace/contracts';
import { Hono } from 'hono';
import type { RequireAccount } from '../sessions/require-account.middleware';
import type { UsageService } from './usage.service';

export interface UsageRoutesOptions {
  requireAccount: RequireAccount;
  usage: Pick<UsageService, 'disk'>;
}

/** The gauge of the account menu: two numbers, nothing of anyone. */
export function createUsageRoutes({ requireAccount, usage }: UsageRoutesOptions) {
  return new Hono().get(CORE_API_PATHS.usageSummary, requireAccount(), async (context) => {
    context.header('Cache-Control', 'no-store');
    const disk = await usage.disk();
    return context.json({
      usedBytes: disk ? disk.totalBytes - disk.freeBytes : 0,
      totalBytes: disk?.totalBytes ?? null,
    } satisfies UsageSummary);
  });
}
