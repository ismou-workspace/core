import type { Logger } from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import type { CardService } from '../cards/card.service';
import type { CompactionService } from '../compaction/compaction.service';
import type { ConversationRepository } from '../conversations/conversation.repository';
import { conversationNotFound, turnRunning } from '../conversations/conversation.service';
import type { MessageRepository } from '../conversations/message.repository';
import { createMessageTree } from '../conversations/message-tree';
import { answerMetadata } from '../conversations/ui-messages';
import type { EntityGateway } from '../entities/entity.gateway';
import type { EntityCatalogService } from '../entities/entity-catalog';
import type { ConversationFileService } from '../files/conversation-file.service';
import type { MeliousGateway } from '../melious/melious.gateway';
import type { MemoryService } from '../memory/memory.service';
import type { LanguageEngine } from '../models/language-engine';
import type { ModelCatalog } from '../models/model-catalog';
import type { ProviderHealth } from '../models/provider-health';
import type { ReasoningRouter } from '../models/reasoning-router';
import type { OpenAiGateway } from '../openai/openai.gateway';
import type { ArtemisPlatform } from '../platform';
import type { PolicyService } from '../policy/policy.service';
import type { PreferencesService } from '../preferences/preferences.service';
import type { SandboxService } from '../sandbox/sandbox.service';
import type { ServiceSettingsService } from '../settings/service-settings.service';
import type { SkillService } from '../skills/skill.service';
import type { SeenAddressRepository } from '../web/seen-address.repository';
import type { WebService } from '../web/web.service';
import { createAnswerWriter } from './answer-writer';
import { createConversationNaming } from './conversation-naming';
import { createConversationSetup } from './conversation-setup';
import type { ConversationStarter } from './conversation-starter';
import type { MemoryAccess } from './memory-tools';
import type { ModelTasks } from './model-tasks';
import { spokenDecision } from './spoken-decision';
import type { Asker, Job } from './turn-job';
import {
  createTurnMessages,
  type SteerInput,
  type TurnInput,
  type TurnTarget,
} from './turn-messages';
import { createTurnPreparation } from './turn-preparation';
import type { FollowableTurn, TurnRegistry } from './turn-registry';

export type { Asker } from './turn-job';

/** The id a client gives a conversation it starts. */
const NewConversationIdSchema = z.uuid();

/** A steer, when no answer is being written: a message starts one. */
const noAnswerWritten = () =>
  new HTTPException(409, { message: 'No answer is being written: a message starts one.' });

export interface TurnServiceOptions {
  conversations: ConversationRepository;
  messages: MessageRepository;
  compaction: CompactionService;
  files: Pick<
    ConversationFileService,
    | 'attachable'
    | 'link'
    | 'findMany'
    | 'content'
    | 'keep'
    | 'findByName'
    | 'freeName'
    | 'deleteByIds'
  >;
  preferences: Pick<PreferencesService, 'get'>;
  settings: Pick<ServiceSettingsService, 'get' | 'find' | 'capabilities'>;
  memory: Pick<MemoryService, 'current'> & MemoryAccess;
  sandbox: Pick<SandboxService, 'of'>;
  web: WebService;
  skills: Pick<SkillService, 'current' | 'forget'>;
  starter: ConversationStarter;
  openai: Pick<OpenAiGateway, 'drawImage'>;
  engine: LanguageEngine;
  reasoning: Pick<ReasoningRouter, 'choose'>;
  tasks: ModelTasks;
  models: ModelCatalog;
  meliousGateway: Pick<MeliousGateway, 'executeTool'>;
  turns: TurnRegistry;
  /** Who answers are written for, and how their tools run. */
  platformPreferences: ArtemisPlatform['preferences'];
  callTool: ArtemisPlatform['core']['callTool'];
  apps: ArtemisPlatform['apps'];
  policy: PolicyService;
  health: Pick<ProviderHealth, 'succeeded' | 'failed'>;
  /** The core's entities, for the person asking. */
  entities: EntityGateway;
  /** What the assistant is told of them. */
  catalog: Pick<EntityCatalogService, 'current' | 'learn'>;
  /** The cards of the things answers show. */
  cards: Pick<CardService, 'forAnswer'>;
  /** Keeps the addresses answers found, and those people wrote. */
  addresses: Pick<SeenAddressRepository, 'add'>;
  logger: Logger;
}

/**
 * Answers: a message people send (or edit), or an answer written again. The messages are saved
 * at once (`createTurnMessages`) and the answer written in the background (`createAnswerWriter`),
 * its message prepared for Melious first (`createTurnPreparation`); clients follow it through the
 * turn registry.
 */
export function createTurnService(options: TurnServiceOptions) {
  const { conversations, messages, turns, settings } = options;
  const turnMessages = createTurnMessages(options);
  const preparation = createTurnPreparation(options);
  const naming = createConversationNaming(options);
  const setupOf = createConversationSetup(options);
  const writer = createAnswerWriter({
    ...options,
    preferences: options.platformPreferences,
    melious: options.meliousGateway,
    preparation,
    naming,
    setupOf,
  });

  /**
   * Where a turn's messages go: the conversation the id names when it exists (the account's
   * own). Unknown, a first message starts a side conversation under that id.
   */
  function targetOf(asker: Asker, conversationId: string, input: TurnInput): TurnTarget {
    const record = conversations.find(conversationId);
    if (record) {
      if (record.accountId !== asker.accountId) throw conversationNotFound();
      return { conversationId, record };
    }
    if (input.kind !== 'message' || input.parentId !== null) throw conversationNotFound();
    if (!NewConversationIdSchema.safeParse(conversationId).success) {
      throw new HTTPException(400, { message: 'A new conversation is named by a UUID.' });
    }
    return { conversationId, record: undefined };
  }

  /**
   * What the person wrote while asked: "yes" or "no" answers (never a deletion for good), anything
   * else closes the question, and the answer reads it.
   */
  function answerApproval(conversationId: string, input: SteerInput): void {
    const open = turns.openApproval(conversationId);
    if (!open) return;
    const alone = input.fileIds.length === 0 && input.entities.length === 0;
    const spoken = alone ? spokenDecision(input.text) : undefined;
    if (spoken && open.approval.effect !== 'destroy') {
      turns.answer(conversationId, open.id, { kind: 'approval', decision: spoken });
    } else {
      turns.supersede(conversationId);
    }
  }

  return {
    /**
     * Saves the message (or the answer to write again) and starts the answer in the
     * background. A first message to a conversation unknown yet starts it, under the id its
     * client chose.
     */
    async start(asker: Asker, conversationId: string, input: TurnInput): Promise<FollowableTurn> {
      const target = targetOf(asker, conversationId, input);
      const { record } = target;
      if (record && turns.isRunning(record.id)) throw turnRunning();
      // Read before anything is saved: no model at all refuses the message (503).
      const model = record && (await options.models.refFor(record));
      if (record && model && model !== record.model) conversations.update(record.id, { model });

      // Read before anything is saved: an entity out of reach refuses the message.
      const attachedEntities = await turnMessages.readAttached(asker, input);
      if (record && turns.isRunning(record.id)) throw turnRunning();
      const { conversation, person, answer } = await turnMessages.save(
        asker,
        record && model ? { ...target, record: { ...record, model } } : target,
        input,
        attachedEntities,
      );
      const now = new Date();
      conversations.update(conversation.id, {
        activeLeafId: answer.id,
        updatedAt: now,
      });
      const tree = createMessageTree(messages.nodesByConversation(conversation.id));
      messages.markVisited(tree.choicesTo(answer.id), now);
      const job: Job = {
        meliousApiKey: settings.find('melious')?.key,
        conversation,
        person,
        answer,
        names: conversation.title === null && person.parentId === null,
        asker,
        page: input.kind === 'message' ? input.page : undefined,
      };
      const identity = {
        conversationId: conversation.id,
        messageId: answer.id,
        accountId: asker.accountId,
        metadata: answerMetadata(answer, { versionIds: tree.versionIdsOf(answer) }),
      };
      return turns.start(identity, (handle) => writer.write(job, handle));
    },

    /**
     * Sends a steer to the answer being written in the conversation: it joins the answer at its
     * next step, and is saved with it. 409 when no answer is being written.
     */
    async steer(asker: Asker, conversationId: string, input: SteerInput): Promise<void> {
      const record = conversations.find(conversationId);
      if (!record || record.accountId !== asker.accountId) throw conversationNotFound();
      if (!turns.isRunning(record.id)) throw noAnswerWritten();
      // Read before anything is kept: an entity out of reach refuses the steer.
      const attachedEntities = await turnMessages.readAttached(asker, input);
      if (!turns.isRunning(record.id)) throw noAnswerWritten();
      const steer = turnMessages.steerOf(asker, record.id, input, attachedEntities);
      if (!turns.steer(record.id, steer)) throw noAnswerWritten();
      answerApproval(record.id, input);
    },
  };
}

export type TurnService = ReturnType<typeof createTurnService>;
