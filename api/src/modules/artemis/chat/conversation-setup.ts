import type { Logger } from '@ismou-workspace/server-kit';
import type {
  ConversationRecord,
  ConversationRepository,
} from '../conversations/conversation.repository';
import type { EntityCatalogService } from '../entities/entity-catalog';
import type { ModelCatalog } from '../models/model-catalog';
import type { AppSession } from '../platform';
import type { PreferencesService } from '../preferences/preferences.service';
import type { ServiceSettingsService } from '../settings/service-settings.service';
import type { WebService } from '../web/web.service';
import { type ChatTool, chatTools } from './chat-tools';
import { newSecret } from './system-context';
import { systemPromptFor } from './system-prompt';
import { createTypeTools, type TypeTool } from './type-tools';

/** What a model is given with every request of an answer, its messages aside. */
export interface ConversationSetup {
  /** The name of the tag the conversation's system context is written under: its own, for good. */
  secret: string;
  system: string;
  tools: ChatTool[];
  /** Those of `tools` that are types' own. */
  typeTools: TypeTool[];
  /** The person has a computer (Dormice): its tools, and the skills kept on it. */
  sandbox: boolean;
}

export interface ConversationSetupOptions {
  conversations: Pick<ConversationRepository, 'update'>;
  settings: Pick<ServiceSettingsService, 'capabilities'>;
  models: Pick<ModelCatalog, 'nameOf' | 'providerNameOf'>;
  web: Pick<WebService, 'toolsFor'>;
  /** The types the account reaches: their tools. */
  catalog: Pick<EntityCatalogService, 'current'>;
  preferences: Pick<PreferencesService, 'get'>;
  logger: Logger;
}

/** Who the answer acts for. */
export interface SetupAsker {
  accountId: string;
  session: AppSession;
  granted: readonly string[];
}

/**
 * The setup of a conversation's next answer, from what is set up now: a conversation keeps none of
 * it, so what an administrator connects or removes reaches every conversation at its next answer.
 */
export function createConversationSetup({
  conversations,
  settings,
  models,
  web,
  catalog,
  preferences,
  logger,
}: ConversationSetupOptions) {
  /** Told once of each tool left out. */
  const told = new Set<string>();
  const skipped = (name: string, reason: string) => {
    if (told.has(name)) return;
    told.add(name);
    logger.warn({ tool: name, reason }, 'artemis:tool-skipped');
  };

  async function typeToolsOf({ accountId, session, granted }: SetupAsker) {
    const current = await catalog.current(accountId, session);
    return current === 'unavailable' ? [] : createTypeTools(current, granted, skipped);
  }

  return async function setupOf(
    conversation: ConversationRecord,
    asker: SetupAsker,
  ): Promise<ConversationSetup> {
    const { model } = conversation;
    const { visuals, imageGeneration: images, sandbox } = settings.capabilities();
    const [webTools, typeTools] = await Promise.all([web.toolsFor(model), typeToolsOf(asker)]);
    const { showProgress: progress } = preferences.get(asker.accountId);
    const secret = conversation.secret ?? newSecret();
    // Conversations from before secrets have none: their next answer gives one.
    if (!conversation.secret) conversations.update(conversation.id, { secret });
    return {
      secret,
      system: systemPromptFor({
        secret,
        visuals,
        images,
        sandbox,
        main: conversation.isMain,
        web: webTools.length > 0,
        progress,
        model: models.nameOf(model),
        provider: models.providerNameOf(model),
      }),
      tools: [
        ...chatTools({ images, sandbox, progress }, webTools),
        ...typeTools.map(({ spec }) => spec),
      ],
      typeTools,
      sandbox,
    };
  };
}

export type SetupOf = ReturnType<typeof createConversationSetup>;
