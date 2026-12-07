import { hasPermissions, type Permission } from '@ismou-workspace/contracts';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import type { RequirePermissions } from '../sessions/require-permissions.middleware';
import {
  SEARCH_KINDS,
  type SearchKind,
  type SearchResults,
  type SearchService,
} from './search.service';

/**
 * GET `?q=&kind=` → `SearchResults`: the search across Admin. Each kind needs the permission
 * its list needs; an account reading neither is refused.
 */
export const CORE_SEARCH_PATH = '/api/search';

export const SearchQuerySchema = z.object({
  q: z.string().trim().max(100).default(''),
  kind: z.enum(SEARCH_KINDS).optional(),
});

/** What an account must hold to find each kind: the permission listing it in Admin. */
const READ_PERMISSIONS: Record<SearchKind, Permission> = {
  app: 'admin:apps:read',
  account: 'admin:accounts:read',
};

export interface SearchRoutesOptions {
  searchService: SearchService;
  requirePermissions: RequirePermissions;
}

export function createSearchRoutes({ searchService, requirePermissions }: SearchRoutesOptions) {
  return new Hono().get(
    CORE_SEARCH_PATH,
    requirePermissions(),
    validate('query', SearchQuerySchema),
    (context) => {
      const { q, kind } = context.req.valid('query');
      const { permissions } = context.get('current');
      const allowed = SEARCH_KINDS.filter((candidate) =>
        hasPermissions(permissions, [READ_PERMISSIONS[candidate]]),
      );
      const refused = kind ? !allowed.includes(kind) : allowed.length === 0;
      if (refused) {
        const missing = kind ? [READ_PERMISSIONS[kind]] : Object.values(READ_PERMISSIONS);
        throw new HTTPException(403, { message: `Missing permission: ${missing.join(' or ')}.` });
      }
      context.header('Cache-Control', 'no-store');
      return context.json(
        searchService.search({ query: q, kind, allowed }) satisfies SearchResults,
      );
    },
  );
}
