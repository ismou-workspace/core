import { TOOL_NAMES } from '@ismou-workspace/artemis-contracts';
import { z } from 'zod';
import type { AnswerGuard } from '../policy/answer-guard';
import type { WebService } from '../web/web.service';
import { artemisTool } from './artemis-tool';
import type { ChatTool } from './chat-tools';
import { type ToolHandler, withInput } from './tool-input';
import { failed, succeeded } from './tool-outcome';

export const UNSEEN_ADDRESS = 'This address was not given by the person or found by a search.';

const WebSearchInputSchema = z.object({
  query: z.string().min(1).max(400).describe('What to search for.'),
  count: z.number().int().min(1).max(10).default(5).describe('How many pages to return.'),
});

const WebFetchInputSchema = z.object({
  url: z.string().min(1).max(2_000).describe('The page’s address (http or https).'),
});

/** The web tools Artemis runs itself (Brave Search or Exa). */
export function webTools(): ChatTool[] {
  return [
    artemisTool(
      TOOL_NAMES.webSearch,
      'Searches the web. Returns pages with their title, address and an excerpt.',
      WebSearchInputSchema,
    ),
    artemisTool(TOOL_NAMES.webFetch, 'Reads the text of a web page.', WebFetchInputSchema),
  ];
}

export function createWebToolHandlers(
  web: Pick<WebService, 'search' | 'read'>,
  guard: Pick<AnswerGuard, 'found' | 'mayFetch'>,
): Readonly<Record<string, ToolHandler>> {
  return {
    [TOOL_NAMES.webSearch]: withInput(WebSearchInputSchema, async ({ query, count }, signal) => {
      const results = await web.search(query, count, signal);
      const text =
        results.map((r) => `${r.title}\n${r.url}\n${r.excerpt}`.trim()).join('\n\n') ||
        'No page was found.';
      for (const result of results) guard.found(result.url);
      const sources = results.map(({ title, url }) => ({ title, url }));
      return succeeded(text, { sources });
    }),
    [TOOL_NAMES.webFetch]: withInput(WebFetchInputSchema, async ({ url }, signal) => {
      if (!guard.mayFetch(url)) return failed(UNSEEN_ADDRESS);
      const page = await web.read(url, signal);
      guard.found(page.url);
      return succeeded(`${page.title}\n${page.url}\n\n${page.text}`, {
        sources: [{ title: page.title, url: page.url }],
      });
    }),
  };
}
