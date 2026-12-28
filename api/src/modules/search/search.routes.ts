import { BAR_API_PATHS, SearchQuerySchema } from '@ismou-workspace/core-contracts';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import type { RequirePermissions } from '../sessions/require-permissions.middleware';
import type { SearchService } from './search.service';

export interface SearchRoutesOptions {
  searchService: SearchService;
  requirePermissions: RequirePermissions;
}

/**
 * GET `SearchQuery` → one JSON `SearchChunk` per line, as the providers answer. The core's
 * session only: an app's token would read every app through it.
 */
export function createSearchRoutes({ searchService, requirePermissions }: SearchRoutesOptions) {
  return new Hono().get(
    BAR_API_PATHS.search,
    requirePermissions(),
    validate('query', SearchQuerySchema),
    (context) => {
      const left = new AbortController();
      const chunks = searchService.search(
        context.get('current').account.id,
        context.req.valid('query'),
        AbortSignal.any([context.req.raw.signal, left.signal]),
      );
      const encoder = new TextEncoder();
      const body = new ReadableStream<Uint8Array>({
        async pull(controller) {
          const { done, value } = await chunks.next();
          // The browser may have left while this line was waited for.
          if (left.signal.aborted) return;
          if (done) controller.close();
          else controller.enqueue(encoder.encode(`${JSON.stringify(value)}\n`));
        },
        // The browser leaves: every provider call stops.
        cancel() {
          left.abort();
        },
      });
      return context.body(body, 200, {
        'Content-Type': 'application/x-ndjson',
        'Cache-Control': 'no-store, no-transform',
        // A proxy in front of the core passes each line as it comes.
        'X-Accel-Buffering': 'no',
      });
    },
  );
}
