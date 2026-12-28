import { CORE_WEB_API_PATHS } from '@ismou-workspace/core-contracts';
import { Hono } from 'hono';
import type { RequirePermissions } from '../sessions/require-permissions.middleware';
import type { ExportService } from './export.service';

export interface ExportRoutesOptions {
  exportService: ExportService;
  requirePermissions: RequirePermissions;
}

/** The download of everything an account keeps: for its own browser only. */
export function createExportRoutes({ exportService, requirePermissions }: ExportRoutesOptions) {
  return new Hono().get(CORE_WEB_API_PATHS.accountExport, requirePermissions(), (context) => {
    const archive = exportService.start(context.var.current.account.id);
    const date = new Date().toISOString().slice(0, 10);
    return context.body(archive, 200, {
      'content-type': 'application/zip',
      'content-disposition': `attachment; filename="ismou-export-${date}.zip"`,
      'cache-control': 'no-store',
    });
  });
}
