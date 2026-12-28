import {
  type ActionTrace,
  APPROVAL_TIMEOUT_MS,
  type Approval,
  type ApprovalDecision,
  TOOL_TIMEOUT_MS,
  UPLOAD_TOOL_TIMEOUT_MS,
} from '@ismou-workspace/artemis-contracts';
import {
  type Entity,
  entityTitleOf,
  entityTypeMessages,
  type ToolEffect,
  type ToolUndo,
} from '@ismou-workspace/contracts';
import { z } from 'zod';
import type { AnswerCards } from '../cards/card.service';
import type { Thing } from '../cards/thing-ref.repository';
import { EntityCallError, type EntityGateway } from '../entities/entity.gateway';
import type {
  AppSession,
  ArtemisPlatform,
  EntityToolCall,
  EntityToolOutcome,
  ToolEntity,
} from '../platform';
import type { PolicyService } from '../policy/policy.service';
import { verdictOf } from '../policy/tool-policy';
import { approvalOf, type Person } from './approval';
import { asData } from './entity-tool-runner';
import type { ToolHandler } from './tool-input';
import { failed, succeeded, type ToolOutcome } from './tool-outcome';
import type { WaitReply, WaitRequest } from './turn-registry';
import { PERSON_ASKED, type ToolSource, type TypeTool } from './type-tools';

/** What a trace keeps to take the action back: never given to a client. */
export interface UndoCall {
  call: Omit<EntityToolCall, 'files' | 'confirmed'>;
}

export interface TypeToolsRunOptions {
  tools: readonly TypeTool[];
  session: AppSession;
  accountId: string;
  person: Person;
  cards: Pick<AnswerCards, 'ref' | 'thing'>;
  entities: Pick<EntityGateway, 'read'>;
  callTool: ArtemisPlatform['core']['callTool'];
  /** A file of the conversation, or of the computer, by its name or path. */
  file(name: string, signal: AbortSignal): Promise<File | undefined>;
  policy: Pick<PolicyService, 'effects' | 'isAlwaysAllowed' | 'allowAlways'>;
  /** Waits for the person, as the tool call `toolUseId`. */
  wait(toolUseId: string, request: WaitRequest, timeoutMs: number): Promise<WaitReply | undefined>;
  traced(trace: ActionTrace, undo: UndoCall | undefined): void;
}

/** What the model is told when nothing was done. */
export const NOT_DONE = {
  denied: 'The person declined. Nothing was done. Don’t try again unless they ask.',
  expired: 'No answer in 10 minutes. Nothing was done.',
  superseded: 'The person wrote something instead. Nothing was done. Read their message.',
  edited: 'The person opened the draft to finish it themselves. Don’t send it.',
  unknown: 'No answer in time. It may have been done: read before trying again.',
} as const;

/** What a refusal of the core, or of the app through it, means. */
function refusal(status: number, message: string): ToolOutcome {
  switch (status) {
    case 401:
      return failed('The person is signed out: nothing was done. Tell them to sign in again.');
    case 403:
      return failed(`Not allowed: ${message} Tell the person what is missing.`);
    case 404:
      return failed(`Not found: ${message} It may be gone. Tell the person.`);
    case 400:
    case 409:
    case 422:
      return failed(`Refused: ${message} Tell the person, or fix the input and try again.`);
    default:
      return failed(`The app is unavailable now (${message}). Tell the person.`);
  }
}

/** Keys the core adds to a tool's input, to name what it acts on. */
const ADDED = ['ref', 'parent', 'provider', 'files', PERSON_ASKED] as const;

const AddedSchema = z.object({
  ref: z.string().optional(),
  parent: z.string().optional(),
  provider: z.string().optional(),
  files: z.array(z.string().min(1).max(1_000)).max(10).optional(),
  /** Anything but `true` asks the person. */
  [PERSON_ASKED]: z.unknown().optional(),
});

/** A tool's own input, checked against its JSON Schema. */
function ownInput(tool: TypeTool, given: Record<string, unknown>) {
  const input = Object.fromEntries(
    Object.entries(given).filter(([key]) => !(ADDED as readonly string[]).includes(key)),
  );
  const schema = z.fromJSONSchema(tool.definition.input as Parameters<typeof z.fromJSONSchema>[0]);
  const parsed = schema.safeParse(input);
  if (parsed.success) return { input };
  const issues = parsed.error.issues.map(
    (issue) => `${issue.path.join('.') || 'input'}: ${issue.message}`,
  );
  return { problem: `Invalid input: ${issues.join('; ')}` };
}

const toolEntity = ({ entity, via }: Thing): ToolEntity => ({
  ownerId: entity.ownerId,
  id: entity.id,
  via,
});

/** A call resolved: everything it names, found. */
interface Prepared {
  call: Omit<EntityToolCall, 'confirmed'>;
  source: ToolSource;
  target: Entity | undefined;
  targetThing: Thing | undefined;
  parentTitle: string | undefined;
  /** The model says the person asked for it. */
  personAsked: boolean;
}

/**
 * Runs the types' tools for one answer. The core decides whether the person is asked first
 * (`verdictOf`), shows them what will be done, and keeps what takes it back.
 */
export function createTypeToolHandlers(
  options: TypeToolsRunOptions,
): Readonly<Record<string, ToolHandler>> {
  const { tools, session, accountId, cards, entities, callTool, policy, person } = options;
  /** "Allow every change" was pressed in this answer. */
  let rest = false;

  async function read(tool: TypeTool, thing: Thing) {
    if (thing.entity.type !== tool.type.id && thing.entity.type !== tool.type.parent) {
      throw new EntityCallError(400, `\`${tool.name}\` acts on \`${tool.type.id}\`.`);
    }
    return (await entities.read(session, thing.entity, thing.via)).entity;
  }

  async function prepare(
    tool: TypeTool,
    given: Record<string, unknown>,
    input: Record<string, unknown>,
    signal: AbortSignal,
  ): Promise<Prepared | string> {
    const added = AddedSchema.safeParse(given);
    if (!added.success) return 'Invalid input: `ref`, `parent` and `files` are names.';
    const { ref, parent, provider, files: fileNames = [] } = added.data;
    const { definition, type } = tool;

    let targetThing: Thing | undefined;
    let parentThing: Thing | undefined;
    if (definition.target === 'entity') {
      targetThing = ref ? cards.thing(ref) : undefined;
      if (targetThing?.entity.type !== type.id) {
        return `\`ref\` must be the ref of a \`${type.id}\`, from a tool’s result or an attachment.`;
      }
    }
    if (definition.target === 'parent' && parent !== undefined) {
      parentThing = cards.thing(parent);
      if (parentThing?.entity.type !== type.parent) {
        return `\`parent\` must be the ref of a \`${type.parent}\`.`;
      }
    }
    const named = targetThing ?? parentThing;
    const source = named
      ? tool.sources.find(({ providerId }) => providerId === named.entity.providerId)
      : provider === undefined
        ? tool.sources[0]
        : tool.sources.find(({ key }) => key === provider);
    if (!source) return 'No app can do this there.';

    const spec = definition.files;
    if (fileNames.length > (spec?.max ?? 0) || fileNames.length < (spec?.min ?? 0)) {
      return spec
        ? `Give between ${spec.min} and ${spec.max} \`files\`.`
        : 'This tool takes no files.';
    }
    const files: File[] = [];
    for (const name of fileNames) {
      const file = await options.file(name, signal);
      if (!file) return `There is no file “${name}”.`;
      files.push(file);
    }

    const target = targetThing && (await read(tool, targetThing));
    const parentEntity = parentThing && (await read(tool, parentThing));
    const parentType = parentEntity && type.parent;
    return {
      source,
      target,
      targetThing,
      parentTitle: parentType ? titleOfParent(parentEntity) : undefined,
      personAsked: added.data[PERSON_ASKED] === true,
      call: {
        type: type.id,
        tool: tool.tool,
        providerId: source.providerId,
        ...(source.place !== undefined && !named && { place: source.place }),
        ...(targetThing && { entity: toolEntity(targetThing) }),
        ...(parentThing && { parent: toolEntity(parentThing) }),
        input,
        files,
      },
    };
  }

  /** The parent's title, by whatever names a thing of its data. */
  function titleOfParent(entity: Entity): string {
    const data = entity.data as Record<string, unknown> | null;
    const name = data?.title ?? data?.name;
    return typeof name === 'string' && name ? name : entity.id;
  }

  /** Runs a call, giving it its time and no more. */
  function send(
    call: Prepared['call'],
    confirmed: boolean,
    signal: AbortSignal,
  ): Promise<EntityToolOutcome> {
    const timeout = AbortSignal.timeout(
      call.files.length ? UPLOAD_TOOL_TIMEOUT_MS : TOOL_TIMEOUT_MS,
    );
    return callTool(session, { ...call, confirmed }, AbortSignal.any([signal, timeout])).catch(
      (error: unknown) => {
        if (signal.aborted) throw error;
        return { kind: 'unknown' as const };
      },
    );
  }

  /** The draft tool the Edit button runs, when the answer offers it where this one acts. */
  function draftOf(tool: TypeTool, source: ToolSource): TypeTool | undefined {
    return tools.find(
      (other) =>
        other.type.id === tool.type.id &&
        other.tool === tool.definition.editWith &&
        other.sources.some(({ key }) => key === source.key),
    );
  }

  /** Keeps the draft the person wants to finish, and tells their page where it is. */
  async function edit(
    draft: TypeTool,
    prepared: Prepared,
    reply: Extract<WaitReply, { kind: 'approval' }>,
    signal: AbortSignal,
  ): Promise<ToolOutcome> {
    const outcome = await send({ ...prepared.call, tool: draft.tool }, false, signal);
    const url = outcome.kind === 'done' ? (outcome.result.entity?.url ?? null) : null;
    reply.reply?.(url);
    if (outcome.kind !== 'done') {
      return failed('The person wanted to edit it, but the draft could not be kept. Say so.');
    }
    return failed(NOT_DONE.edited);
  }

  /** Whether the call may go on with `effect`: asked, or not. Else what the model is told. */
  async function agree(
    tool: TypeTool,
    effect: ToolEffect,
    prepared: Prepared,
    toolUseId: string,
    signal: AbortSignal,
  ): Promise<ToolOutcome | undefined> {
    const verdict = verdictOf({
      effect,
      effects: policy.effects(accountId),
      always: policy.isAlwaysAllowed(accountId, tool.name),
      rest,
      personAsked: prepared.personAsked,
    });
    if (verdict === 'run') return undefined;
    const draft = draftOf(tool, prepared.source);
    const approval: Approval = approvalOf({
      tool,
      effect,
      input: prepared.call.input,
      target: prepared.target,
      parentTitle: prepared.parentTitle,
      source: prepared.source,
      fileNames: prepared.call.files.map(({ name }) => name),
      canEdit: draft !== undefined,
      person,
    });
    const answer = await options.wait(
      toolUseId,
      { kind: 'approval', toolUseId, approval },
      APPROVAL_TIMEOUT_MS,
    );
    if (!answer) return failed(NOT_DONE.expired);
    if (answer.kind === 'superseded') return failed(NOT_DONE.superseded);
    if (answer.kind !== 'approval') return failed(NOT_DONE.denied);
    const decisions: Record<Exclude<ApprovalDecision, 'deny' | 'edit'>, () => void> = {
      allow: () => {},
      'allow-rest': () => {
        rest ||= approval.canAllowRest;
      },
      always: () => {
        if (approval.canAlwaysAllow) policy.allowAlways(accountId, tool.name);
      },
    };
    if (answer.decision === 'edit' && draft) return edit(draft, prepared, answer, signal);
    if (answer.decision === 'deny' || answer.decision === 'edit') return failed(NOT_DONE.denied);
    decisions[answer.decision]();
    return undefined;
  }

  /** Records what was done, with what takes it back, and tells the model. */
  function done(
    tool: TypeTool,
    effect: ToolEffect,
    prepared: Prepared,
    result: Extract<EntityToolOutcome, { kind: 'done' }>['result'],
    toolUseId: string,
  ): ToolOutcome {
    const { type } = tool;
    const messages = entityTypeMessages(type, person.locale);
    const entity = result.entity;
    const shown = entity ?? prepared.target;
    const title =
      (shown && entityTitleOf(type, shown.data)) || entityTitleOf(type, prepared.call.input) || '';
    const ref = entity ? cards.ref(entity) : undefined;
    const undo = undoOf(tool, prepared, entity, result.undo);
    options.traced(
      {
        toolUseId,
        appId: prepared.source.providerId,
        text: (messages.tools?.[tool.tool]?.done ?? tool.name).replaceAll('{title}', title),
        effect,
        ref: ref ?? null,
        url: entity?.url ?? null,
        undo: undo ? 'available' : 'none',
      },
      undo,
    );
    return succeeded(
      `Done.\n${asData({
        ...(ref && { ref, title }),
        ...(result.message && { message: result.message }),
      })}`,
    );
  }

  /** The call taking it back; none that would send something. */
  function undoOf(
    tool: TypeTool,
    { call }: Prepared,
    entity: Entity | undefined,
    undo: ToolUndo | undefined,
  ): UndoCall | undefined {
    if (!undo) return undefined;
    const definition = tool.type.tools[undo.tool];
    if (!definition || definition.effect === 'send') return undefined;
    const ownerId = entity?.ownerId ?? call.entity?.ownerId ?? call.parent?.ownerId ?? accountId;
    const via = entity?.access.via ?? call.entity?.via ?? call.parent?.via ?? null;
    return {
      call: {
        type: call.type,
        tool: undo.tool,
        providerId: call.providerId,
        ...(undo.entity !== undefined && { entity: { ownerId, id: undo.entity, via } }),
        ...(undo.parent !== undefined && { parent: { ownerId, id: undo.parent, via } }),
        input: undo.input as Record<string, unknown>,
      },
    };
  }

  async function run(
    tool: TypeTool,
    given: unknown,
    signal: AbortSignal,
    toolUseId: string,
  ): Promise<ToolOutcome> {
    const object = z.record(z.string(), z.unknown()).safeParse(given);
    if (!object.success) return failed('Invalid input: expected an object.');
    const own = ownInput(tool, object.data);
    if (own.input === undefined) return failed(own.problem);
    let prepared: Prepared | string;
    try {
      prepared = await prepare(tool, object.data, own.input, signal);
    } catch (error) {
      if (!(error instanceof EntityCallError)) throw error;
      return refusal(error.status, error.message);
    }
    if (typeof prepared === 'string') return failed(prepared);

    let effect = tool.definition.effect;
    const refused = await agree(tool, effect, prepared, toolUseId, signal);
    if (refused) return refused;
    let outcome = await send(prepared.call, false, signal);
    if (outcome.kind === 'needs') {
      // It does more than declared: judged again, unless what was agreed to says it already.
      if (outcome.effect !== effect) {
        effect = outcome.effect;
        const again = await agree(tool, effect, prepared, toolUseId, signal);
        if (again) return again;
      }
      outcome = await send(prepared.call, true, signal);
    }
    switch (outcome.kind) {
      case 'done':
        return done(tool, effect, prepared, outcome.result, toolUseId);
      case 'refused':
        return refusal(outcome.status, outcome.message);
      case 'needs':
        return failed('The app asked for more again. Nothing was done.');
      default:
        return failed(NOT_DONE.unknown);
    }
  }

  return Object.fromEntries(
    tools.map((tool) => [
      tool.name,
      (input: unknown, signal: AbortSignal, toolUseId: string) =>
        run(tool, input, signal, toolUseId),
    ]),
  );
}
