import {
  APP_PROTOCOL_PATHS,
  allPermissions,
  ENTITY_PARAMS,
  type Entity,
  type EntityAccess,
  type EntityPointer,
  type EntityRef,
  type EntityTool,
  type EntityTypeDefinition,
  fillPath,
  TOOL_CALL_PART,
  TOOL_FILE_PART,
  type ToolCall,
  type ToolEffect,
  ToolResultSchema,
  type ToolUndo,
  typePermission,
} from '@ismou-workspace/contracts';
import { HTTPException } from 'hono/http-exception';
import type { EntityTypeService } from '../entity-types/entity-type.service';
import {
  type EntityAccessService,
  type EntityCaller,
  inheritedPermissions,
  isGone,
  refuseEntityGrant,
  type TypeProvider,
} from './entity-access.service';
import { type PassedBody, type ProviderGateway, ProviderRequestError } from './provider.gateway';

/** How long a tool has to answer; with files to take in, longer. */
const TOOL_TIMEOUT_MS = 30_000;
const TOOL_FILES_TIMEOUT_MS = 120_000;

/** Another entity of the owner's a call names, and the share it is reached through. */
export interface ToolEntity {
  ownerId: string;
  id: string;
  via: EntityPointer | null;
}

export interface EntityToolCall {
  type: string;
  tool: string;
  providerId: string;
  /** Making something at the top: the provider's place. */
  place?: string;
  /** With `target: "entity"`. */
  entity?: ToolEntity;
  /** With `target: "parent"`; left out: at the top of the caller's own. */
  parent?: ToolEntity;
  input: Record<string, unknown>;
  files: File[];
  /** The person agreed to what a first call answered (`needs`). */
  confirmed: boolean;
}

export type EntityToolOutcome =
  | { kind: 'done'; result: { entity?: Entity; undo?: ToolUndo; message?: string } }
  | { kind: 'needs'; effect: ToolEffect }
  | { kind: 'refused'; status: number; message: string }
  /** No answer in time, or a failure: nobody knows whether it ran. */
  | { kind: 'unknown' };

export interface EntityToolServiceOptions {
  entityTypes: Pick<EntityTypeService, 'byId'>;
  access: EntityAccessService;
  gateway: Pick<ProviderGateway, 'json'>;
}

/** The body of the call: JSON, or with files a form holding it and them. */
async function bodyOf(call: ToolCall, files: File[]): Promise<PassedBody> {
  const json = JSON.stringify(call);
  if (!files.length) {
    return {
      bytes: new TextEncoder().encode(json).buffer as ArrayBuffer,
      contentType: 'application/json',
    };
  }
  const form = new FormData();
  form.append(TOOL_CALL_PART, json);
  for (const file of files) form.append(TOOL_FILE_PART, file, file.name);
  const encoded = new Response(form);
  return { bytes: await encoded.arrayBuffer(), contentType: encoded.headers.get('content-type') };
}

/**
 * The types' tools (see docs/architecture/entities/tools.md), run in process for Artemis: no HTTP
 * route leads here. Checked as an operation is, on what the call names; whether the person is
 * asked first is Artemis's own affair.
 */
export function createEntityToolService({
  entityTypes,
  access,
  gateway,
}: EntityToolServiceOptions) {
  /** Who the call is for, within which share, and what an entity it answers with grants. */
  function targetOf(
    caller: EntityCaller,
    types: ReadonlyMap<string, EntityTypeDefinition>,
    type: EntityTypeDefinition,
    tool: EntityTool,
    provider: TypeProvider,
    call: EntityToolCall,
  ): { ownerId: string; within: EntityPointer | undefined; access: EntityAccess } {
    const named = tool.target === 'none' ? undefined : call[tool.target];
    if (tool.target === 'entity' && !named) {
      throw new HTTPException(400, { message: 'This tool acts on an entity.' });
    }
    if (!named) {
      refuseEntityGrant(caller);
      return {
        ownerId: caller.accountId,
        within: undefined,
        access: { permissions: allPermissions(type), via: null },
      };
    }
    // A parent is of the type's parent type; its permissions inherit by name.
    const namedType =
      tool.target === 'entity' ? type : type.parent ? types.get(type.parent) : undefined;
    if (!namedType) throw new HTTPException(400, { message: `\`${type.id}\` has no parent.` });
    const ref: EntityRef = {
      type: namedType.id,
      providerId: provider.app.id,
      ownerId: named.ownerId,
      id: named.id,
    };
    const reach = access.reach(caller, types, namedType, ref, named.via ?? undefined);
    const grant = access.grantFor(reach, tool.permission);
    return {
      ownerId: named.ownerId,
      within: grant?.within,
      access:
        namedType === type
          ? reach.access
          : {
              permissions: inheritedPermissions(type, namedType, reach.access.permissions),
              via: reach.access.via,
            },
    };
  }

  /** Checks the call, then asks the provider to run it. */
  async function run(
    caller: EntityCaller,
    call: EntityToolCall,
    signal: AbortSignal,
  ): Promise<EntityToolOutcome> {
    const types = entityTypes.byId();
    const type = types.get(call.type);
    const tool = type && Object.hasOwn(type.tools, call.tool) ? type.tools[call.tool] : undefined;
    if (!type || !tool) throw new HTTPException(404, { message: 'No such tool.' });
    access.requireScope(caller, type, tool.permission);
    const provider = access.getProvider(type, call.providerId, 'read');
    if (!provider.provided.tools.includes(call.tool)) {
      throw new HTTPException(404, { message: `${provider.app.name} has no such tool.` });
    }
    const target = targetOf(caller, types, type, tool, provider, call);
    access.requireOwnerConsent(target.ownerId, provider, type, tool.permission, caller);

    const named: ToolCall = {
      ...(tool.target === 'entity' && { entity: call.entity?.id }),
      ...(tool.target === 'parent' && call.parent && { parent: call.parent.id }),
      input: call.input as ToolCall['input'],
      ...(call.confirmed && { confirmed: true as const }),
    };
    const query = new URLSearchParams();
    // A place is where something new goes, at the top.
    if (tool.target !== 'entity' && !named.parent && call.place !== undefined) {
      query.set(ENTITY_PARAMS.place, call.place);
    }
    try {
      const result = await gateway.json(
        {
          appUrl: provider.app.url,
          path: fillPath(APP_PROTOCOL_PATHS.providedTool, { type: type.id, tool: call.tool }),
          query,
          method: 'POST',
          token: await access.tokenFor(
            provider,
            caller,
            target.ownerId,
            typePermission(type.id, tool.permission),
            target.within,
          ),
          body: await bodyOf(named, call.files),
          timeoutMs: call.files.length ? TOOL_FILES_TIMEOUT_MS : TOOL_TIMEOUT_MS,
          signal,
        },
        ToolResultSchema,
      );
      const { entity, ...rest } = result;
      return {
        kind: 'done',
        result: {
          ...rest,
          ...(entity && {
            entity: access.entityOf(type, provider, target.ownerId, entity, target.access),
          }),
        },
      };
    } catch (error) {
      if (!(error instanceof ProviderRequestError)) throw error;
      if (error.status === 409 && error.needs) return { kind: 'needs', effect: error.needs };
      if (tool.target === 'entity' && call.entity && isGone(error)) {
        access.forgetIfGone(error, {
          type: type.id,
          providerId: provider.app.id,
          ownerId: target.ownerId,
          id: call.entity.id,
        });
      }
      const failure = access.failure(provider, error);
      return failure.status === 502
        ? { kind: 'unknown' }
        : { kind: 'refused', status: failure.status, message: failure.message };
    }
  }

  return {
    /** A refusal of the core is an outcome too: Artemis tells the model. */
    async runTool(
      caller: EntityCaller,
      call: EntityToolCall,
      signal: AbortSignal,
    ): Promise<EntityToolOutcome> {
      try {
        return await run(caller, call, signal);
      } catch (error) {
        if (!(error instanceof HTTPException)) throw error;
        return { kind: 'refused', status: error.status, message: error.message };
      }
    },
  };
}

export type EntityToolService = ReturnType<typeof createEntityToolService>;
