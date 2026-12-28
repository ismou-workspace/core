import { LocaleSchema } from '@ismou-workspace/contracts';
import { BAR_API_PATHS, type BarCommandList } from '@ismou-workspace/core-contracts';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import { z } from 'zod';
import type { RequirePermissions } from '../sessions/require-permissions.middleware';
import type { CommandService } from './command.service';

export interface CommandRoutesOptions {
  commandService: CommandService;
  requirePermissions: RequirePermissions;
}

const QuerySchema = z.object({ locale: LocaleSchema.default('en') });

/** GET `?locale=` → `BarCommandList`, for the core's own bar: its session only. */
export function createCommandRoutes({ commandService, requirePermissions }: CommandRoutesOptions) {
  return new Hono().get(
    BAR_API_PATHS.commands,
    requirePermissions(),
    validate('query', QuerySchema),
    (context) => {
      const commands = commandService.list(
        context.get('current'),
        context.req.valid('query').locale,
      );
      context.header('Cache-Control', 'no-store');
      return context.json({ commands } satisfies BarCommandList);
    },
  );
}
