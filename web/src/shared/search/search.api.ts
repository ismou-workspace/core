import { fetchResponse, readNdjson } from '@ismou-workspace/app-client';
import { BAR_API_PATHS, SearchChunkSchema } from '@ismou-workspace/core-contracts';

/** The search of everything: each line as it comes. */
export async function* searchEverything(
  query: string,
  app: string | undefined,
  signal: AbortSignal,
) {
  const params = new URLSearchParams({ q: query, ...(app && { app }) });
  const response = await fetchResponse(`${BAR_API_PATHS.search}?${params}`, {
    signal,
    accept: 'application/x-ndjson',
  });
  yield* readNdjson(response, SearchChunkSchema);
}
