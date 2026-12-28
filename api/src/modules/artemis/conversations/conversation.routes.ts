import {
  ARTEMIS_API_PATHS,
  BranchSelectionSchema,
  type Conversation,
  ConversationPageQuerySchema,
  type ConversationSummary,
  ConversationUpdateSchema,
} from '@ismou-workspace/artemis-contracts';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import { z } from 'zod';
import type { ConversationStarter } from '../chat/conversation-starter';
import type { ArtemisPlatform as Platform } from '../platform';
import type { ConversationService } from './conversation.service';

export const ConversationParamsSchema = z.object({ conversationId: z.string() });

export interface ConversationRoutesOptions {
  conversationService: ConversationService;
  conversationStarter: Pick<ConversationStarter, 'ensureMain'>;
  requirePermissions: Platform['requirePermissions'];
  locales: Platform['preferences'];
}

/**
 * The signed-in account's conversations: listed, read, renamed and deleted, the main one included,
 * shown in another version. The main conversation is created empty when it is first read.
 */
export function createConversationRoutes({
  conversationService,
  conversationStarter,
  requirePermissions,
  locales,
}: ConversationRoutesOptions) {
  return (
    new Hono()
      .get(ARTEMIS_API_PATHS.conversations, requirePermissions(), (context) =>
        context.json(
          conversationService.list(
            context.get('current').account.id,
          ) satisfies ConversationSummary[],
        ),
      )
      .delete(ARTEMIS_API_PATHS.conversations, requirePermissions(), async (context) => {
        await conversationService.deleteOwnedBy(context.get('current').account.id);
        return context.body(null, 204);
      })
      // Declared before the conversation route, whose parameter would take its path.
      .get(
        ARTEMIS_API_PATHS.mainConversation,
        requirePermissions(),
        validate('query', ConversationPageQuerySchema),
        async (context) => {
          const main = await conversationStarter.ensureMain(context.get('current').account.id);
          const page = context.req.valid('query');
          return context.json(conversationService.view(main, page) satisfies Conversation);
        },
      )
      .get(
        ARTEMIS_API_PATHS.conversation,
        requirePermissions(),
        validate('param', ConversationParamsSchema),
        validate('query', ConversationPageQuerySchema),
        (context) => {
          const conversation = conversationService.get(
            context.get('current').account.id,
            context.req.valid('param').conversationId,
            context.req.valid('query'),
          );
          return context.json(conversation satisfies Conversation);
        },
      )
      .get(
        ARTEMIS_API_PATHS.conversationExport,
        requirePermissions(),
        validate('param', ConversationParamsSchema),
        (context) => {
          const { account } = context.get('current');
          const { title, markdown } = conversationService.export(
            account.id,
            context.req.valid('param').conversationId,
            {
              name: account.name || account.email,
              locale: locales.of(account.id).locale,
            },
          );
          return context.body(markdown, 200, {
            'content-type': 'text/markdown; charset=utf-8',
            'content-disposition': `attachment; filename="conversation.md"; filename*=UTF-8''${encodeURIComponent(`${title}.md`)}`,
          });
        },
      )
      .patch(
        ARTEMIS_API_PATHS.conversation,
        requirePermissions(),
        validate('param', ConversationParamsSchema),
        validate('json', ConversationUpdateSchema),
        (context) => {
          const summary = conversationService.update(
            context.get('current').account.id,
            context.req.valid('param').conversationId,
            context.req.valid('json'),
          );
          return context.json(summary satisfies ConversationSummary);
        },
      )
      .delete(
        ARTEMIS_API_PATHS.conversation,
        requirePermissions(),
        validate('param', ConversationParamsSchema),
        async (context) => {
          await conversationService.delete(
            context.get('current').account.id,
            context.req.valid('param').conversationId,
          );
          return context.body(null, 204);
        },
      )
      .put(
        ARTEMIS_API_PATHS.branch,
        requirePermissions(),
        validate('param', ConversationParamsSchema),
        validate('json', BranchSelectionSchema),
        (context) => {
          const conversation = conversationService.selectBranch(
            context.get('current').account.id,
            context.req.valid('param').conversationId,
            context.req.valid('json').messageId,
          );
          return context.json(conversation satisfies Conversation);
        },
      )
  );
}
