import { ARTEMIS_TOPICS } from '@ismou-workspace/artemis-contracts';
import { createSilentLogger, type Logger, type SecretBox } from '@ismou-workspace/server-kit';
import type { ArtemisDatabase } from './artemis-database';
import { createConversationStarter } from './chat/conversation-starter';
import { createModelTasks } from './chat/model-tasks';
import { createTurnRoutes } from './chat/turn.routes';
import { createTurnService, INTERRUPTED_ANSWER_ERROR } from './chat/turn.service';
import { createTurnRegistry } from './chat/turn-registry';
import { createCompactionRepository } from './compaction/compaction.repository';
import { createCompactionRoutes } from './compaction/compaction.routes';
import { createCompactionService } from './compaction/compaction.service';
import { createConversationRepository } from './conversations/conversation.repository';
import { createConversationRoutes } from './conversations/conversation.routes';
import { createConversationService } from './conversations/conversation.service';
import { createMessageRepository } from './conversations/message.repository';
import { createRawMessageRoutes } from './developer/raw-message.routes';
import { createRawMessageService } from './developer/raw-message.service';
import { createDictationRoutes } from './dictation/dictation.routes';
import { createDictationService } from './dictation/dictation.service';
import { createEntityGateway } from './entities/entity.gateway';
import { createEntityCatalogService } from './entities/entity-catalog';
import { createConversationFileRepository } from './files/conversation-file.repository';
import { createConversationFileRoutes } from './files/conversation-file.routes';
import { createConversationFileService } from './files/conversation-file.service';
import { createMeliousGateway } from './melious/melious.gateway';
import { createMemoryRoutes } from './memory/memory.routes';
import { createMemoryService } from './memory/memory.service';
import { createMemoryFileRepository } from './memory/memory-file.repository';
import { createLanguageEngine } from './models/language-engine';
import { createModelRoutes } from './models/model.routes';
import { createModelCatalog } from './models/model-catalog';
import { createModelSelectionRepository } from './models/model-selection.repository';
import { AnthropicProvider } from './models/providers/anthropic.provider';
import { MeliousProvider } from './models/providers/melious.provider';
import { MistralProvider } from './models/providers/mistral.provider';
import { OpenAiProvider } from './models/providers/openai.provider';
import { createReasoningRouter } from './models/reasoning-router';
import { createTypeSafeGateway } from './models/typesafe.gateway';
import { createOpenAiGateway } from './openai/openai.gateway';
import type { ArtemisPlatform } from './platform';
import { createAccountPreferenceRepository } from './preferences/account-preference.repository';
import { createPreferencesRoutes } from './preferences/preferences.routes';
import { createPreferencesService } from './preferences/preferences.service';
import { createDormiceGateway } from './sandbox/dormice.gateway';
import { createSandboxService } from './sandbox/sandbox.service';
import { createMessageSearchRepository } from './search/message-search.repository';
import { createSearchRoutes } from './search/search.routes';
import { createSearchService } from './search/search.service';
import { createServiceKeyRepository } from './settings/service-key.repository';
import { createServiceSettingsRoutes } from './settings/service-settings.routes';
import {
  createServiceSettingsService,
  type ServiceSeeds,
} from './settings/service-settings.service';
import { createSkillRoutes } from './skills/skill.routes';
import { createSkillService } from './skills/skill.service';
import { createSkillListRepository } from './skills/skill-list.repository';
import { createVisualsRoutes } from './visuals/visuals.routes';
import { createVisualsService } from './visuals/visuals.service';
import { createWebLookupRepository } from './visuals/web-lookup.repository';
import { createWebPictureRepository } from './visuals/web-picture.repository';
import { createBraveGateway } from './web/brave.gateway';
import { createBraveKeys } from './web/brave-keys';
import { createExaGateway } from './web/exa.gateway';
import { createPublicWebGateway, type WebFetch } from './web/public-web.gateway';
import { createWebService } from './web/web.service';

/** How often attachments people gave up on, and stale web lookups, are dropped. */
const CLEANUP_INTERVAL_MS = 60 * 60 * 1000;

export interface ArtemisOptions {
  database: ArtemisDatabase;
  /** What the core gives Artemis: who asks, its files, its live updates, the entities. */
  platform: ArtemisPlatform;
  /** Seals the services' keys in the database, under the core's key (`loadSecretKey`). */
  secrets: SecretBox;
  /** The services Artemis starts with, when none is set yet. */
  serviceSeeds?: ServiceSeeds;
  /** Logs failures. Without one (tests), nothing is logged. */
  logger?: Logger;
  /** Outbound HTTP to Melious (tests). Defaults to the global `fetch`. */
  meliousFetch?: typeof globalThis.fetch;
  mistralFetch?: typeof globalThis.fetch;
  /** Outbound HTTP to Brave Search (tests). Defaults to the global `fetch`. */
  braveFetch?: typeof globalThis.fetch;
  /** Outbound HTTP to Exa (tests). */
  exaFetch?: typeof globalThis.fetch;
  /** Outbound HTTP to TypeSafe AI (tests). */
  typesafeFetch?: typeof globalThis.fetch;
  /** Outbound HTTP to Anthropic (tests). */
  anthropicFetch?: typeof globalThis.fetch;
  /** Outbound HTTP to Dormice (tests). */
  dormiceFetch?: typeof globalThis.fetch;
  /** Outbound HTTP to OpenAI (tests). Defaults to the global `fetch`. */
  openaiFetch?: typeof globalThis.fetch;
  /** Outbound HTTP to the open web (tests). Defaults to a fetch reaching public addresses only. */
  webFetch?: WebFetch;
  /** Runs the background work (cleanups) on a timer. Off in tests. */
  background?: boolean;
}

/**
 * Artemis, the core's assistant: one assistant each account talks with, in its main conversation and in
 * side conversations. Melious answers and runs hosted tools, Artemis runs its own tools (memory,
 * and pictures OpenAI draws), Brave Search finds pictures and products, and OpenAI or Melious
 * writes what people dictate. Conversations, their files, memory and skills are each account's own, the files and the
 * memory on the core storage.
 *
 * `stop` ends the answers being written (each saves what it wrote) and the background work.
 */
export function createArtemis({
  database,
  platform,
  secrets,
  serviceSeeds = {},
  logger,
  meliousFetch,
  mistralFetch,
  braveFetch,
  exaFetch,
  typesafeFetch,
  openaiFetch,
  anthropicFetch,
  dormiceFetch,
  webFetch,
  background = false,
}: ArtemisOptions) {
  const log = logger ?? createSilentLogger();
  const selections = createModelSelectionRepository(database);
  const settingsService = createServiceSettingsService({
    keys: createServiceKeyRepository(database, secrets),
    selections,
  });
  settingsService.seed(serviceSeeds);

  const conversations = createConversationRepository(database, {
    changed: (accountId) => void platform.changes.topic(accountId, ARTEMIS_TOPICS.conversations),
  });
  const messages = createMessageRepository(database);
  const interrupted = messages.failRunning(INTERRUPTED_ANSWER_ERROR);
  if (interrupted > 0) log.warn({ count: interrupted }, 'Answers were interrupted by a restart.');
  const indexed = messages.indexMissing();
  if (indexed > 0) log.info({ count: indexed }, 'Messages were added to the search index.');

  const models = createModelCatalog({
    providers: [
      new MeliousProvider(meliousFetch),
      new MistralProvider(mistralFetch),
      new OpenAiProvider(openaiFetch),
      new AnthropicProvider(anthropicFetch),
    ],
    settings: settingsService,
    selections,
  });
  const engine = createLanguageEngine({ models });
  const reasoning = createReasoningRouter({
    models,
    settings: settingsService,
    typesafe: createTypeSafeGateway({ fetch: typesafeFetch }),
    logger: log,
  });
  const tasks = createModelTasks({ engine });
  const meliousGateway = createMeliousGateway({ fetch: meliousFetch });
  const openai = createOpenAiGateway({ fetch: openaiFetch });
  const sandboxService = createSandboxService({
    dormice: createDormiceGateway({ fetch: dormiceFetch }),
    settings: settingsService,
  });
  const skillService = createSkillService({
    sandbox: sandboxService,
    lists: createSkillListRepository(database),
    logger: log,
  });
  const braveGateway = createBraveGateway({ fetch: braveFetch });
  const braveKeys = createBraveKeys({ settings: settingsService, logger: log });
  const publicWeb = createPublicWebGateway({ fetch: webFetch });
  const webService = createWebService({
    settings: settingsService,
    models,
    melious: meliousGateway,
    brave: braveGateway,
    braveKeys,
    exa: createExaGateway({ fetch: exaFetch }),
    web: publicWeb,
  });
  const conversationStarter = createConversationStarter({ conversations, models });
  const turns = createTurnRegistry({
    // An answer no page saw end is unread, until a page shows its conversation.
    onEnd: ({ conversationId, messageId }, { followed, status }) => {
      if (!followed) conversations.update(conversationId, { unread: true });
      // Only a complete turn is compacted, once it is no longer running: a stopped or failed one
      // waits for the next full turn.
      if (status !== 'complete') return;
      try {
        compaction.schedule({
          conversationId,
          leafId: messageId,
          model: conversations.find(conversationId)?.model ?? null,
        });
      } catch (error) {
        log.error({ err: error, conversationId }, 'Compaction could not be scheduled.');
      }
    },
  });
  const preferencesService = createPreferencesService({
    preferences: createAccountPreferenceRepository(database),
  });
  const memoryService = createMemoryService({
    files: createMemoryFileRepository(database),
    storage: platform.storage,
    logger: log,
  });
  const fileService = createConversationFileService({
    files: createConversationFileRepository(database),
    storage: platform.storage,
    sandbox: sandboxService,
    logger: log,
  });
  const compaction = createCompactionService({
    chunks: createCompactionRepository(database),
    messages,
    summarizer: tasks,
    turns,
    logger: log,
    // The skills the assistant is told of are read again as the context is written anew.
    onCompacted: async (conversationId) => {
      const accountId = conversations.find(conversationId)?.accountId;
      if (accountId) await skillService.refresh(accountId);
    },
  });
  const conversationService = createConversationService({
    conversations,
    messages,
    files: fileService,
    turns,
    compaction,
  });
  const entities = createEntityGateway({ core: platform.core });
  const entityCatalog = createEntityCatalogService({ entities, logger: log });
  const turnService = createTurnService({
    conversations,
    messages,
    compaction,
    files: fileService,
    preferences: preferencesService,
    settings: settingsService,
    memory: memoryService,
    sandbox: sandboxService,
    web: webService,
    skills: skillService,
    openai,
    engine,
    reasoning,
    tasks,
    models,
    meliousGateway,
    starter: conversationStarter,
    turns,
    entities,
    catalog: entityCatalog,
    logger: log,
  });
  const visualsService = createVisualsService({
    brave: braveGateway,
    braveKeys,
    web: publicWeb,
    pictures: createWebPictureRepository(database),
    lookups: createWebLookupRepository(database),
    settings: settingsService,
    logger: log,
  });

  const searchService = createSearchService({
    conversations: conversationService,
    messages: createMessageSearchRepository(database),
  });

  const dictationService = createDictationService({
    melious: meliousGateway,
    openai,
    settings: settingsService,
  });

  const timers: NodeJS.Timeout[] = [];
  if (background) {
    const every = (intervalMs: number, task: () => Promise<void> | void, what: string) => {
      const timer = setInterval(() => {
        Promise.resolve()
          .then(task)
          .catch((error: unknown) => log.error({ err: error }, `${what} failed.`));
      }, intervalMs);
      timer.unref();
      timers.push(timer);
    };
    every(CLEANUP_INTERVAL_MS, () => fileService.sweepUnlinked(), 'Dropping unused attachments');
    every(CLEANUP_INTERVAL_MS, () => visualsService.sweep(), 'Dropping stale web lookups');
  }

  const routes = [
    createServiceSettingsRoutes({
      settingsService,
      requirePermissions: platform.requirePermissions,
      requireAdministrator: platform.requireAdministrator,
    }),
    createModelRoutes({ models, requireAdministrator: platform.requireAdministrator }),
    createPreferencesRoutes({
      preferencesService,
      requirePermissions: platform.requirePermissions,
    }),
    createConversationRoutes({
      conversationService,
      conversationStarter,
      requirePermissions: platform.requirePermissions,
    }),
    createCompactionRoutes({
      conversationService,
      compaction,
      preferencesService,
      requirePermissions: platform.requirePermissions,
      requireAdministrator: platform.requireAdministrator,
    }),
    createRawMessageRoutes({
      conversationService,
      rawMessageService: createRawMessageService({
        messages,
        files: fileService,
        settings: settingsService,
      }),
      preferencesService,
      requirePermissions: platform.requirePermissions,
      requireAdministrator: platform.requireAdministrator,
    }),
    createSearchRoutes({ searchService, requirePermissions: platform.requirePermissions }),
    createTurnRoutes({
      turnService,
      conversationService,
      turns,
      requirePermissions: platform.requirePermissions,
    }),
    createConversationFileRoutes({
      fileService,
      requirePermissions: platform.requirePermissions,
    }),
    createMemoryRoutes({ memoryService, requirePermissions: platform.requirePermissions }),
    createSkillRoutes({ skillService, requirePermissions: platform.requirePermissions }),
    createVisualsRoutes({ visualsService, requirePermissions: platform.requirePermissions }),
    createDictationRoutes({
      dictationService,
      requirePermissions: platform.requirePermissions,
    }),
  ];

  return {
    /** Artemis's API, under `/api/artemis`. */
    routes,
    /** Whether a model's provider is set up: Artemis can answer. */
    available: () => settingsService.capabilities().assistant,
    /** Drops everything Artemis keeps of a deleted account; throws to be tried again. */
    async forgetAccount(accountId: string): Promise<void> {
      await conversationService.deleteOwnedBy(accountId);
      await fileService.deleteOwnedBy(accountId);
      preferencesService.forget(accountId);
      entityCatalog.forget(accountId);
      await memoryService.forgetAll(accountId);
      // Their skills go with their computer.
      skillService.forget(accountId);
      await sandboxService.destroy(accountId);
    },
    /** Ends the answers being written and the background work. */
    stop(): Promise<void> {
      for (const timer of timers) clearInterval(timer);
      return turns.stopAll();
    },
  };
}
