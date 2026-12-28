import type {
  Account,
  DelegablePermission,
  Entity,
  EntityPointer,
  FileVisibility,
  Locale,
  NotificationInput,
  StoredFile,
  ToolEffect,
  ToolUndo,
} from '@ismou-workspace/contracts';
import type { MiddlewareHandler } from 'hono';

/*
 * What Artemis needs of the core it is part of: who asks, its files, its live updates and the
 * entities. Artemis reaches the rest of the core through these alone.
 */

/** The account Artemis acts for, to the entities: their calls carry it. */
export interface AppSession {
  accountId: string;
}

/** Hono environment of the routes guarded by `requirePermissions`. */
export interface ArtemisRouteEnv {
  Variables: {
    current: {
      account: Account;
      /** What Artemis may use for the account: every permission of every type. */
      permissions: DelegablePermission[];
      /** Whether the account administers the platform's apps, from the core's own pages. */
      administrator: boolean;
    };
    appSession: AppSession;
  };
}

/** Artemis's files on the core storage: its own, never an account's. */
export interface CoreStorageClient {
  upload(upload: { file: Blob; visibility: FileVisibility }): Promise<StoredFile>;
  /** The file's content, whatever its visibility; a 404 once it is gone. */
  read(fileId: string): Promise<Response>;
  delete(fileId: string): Promise<void>;
}

/** A thing a tool call names, and the share it is reached through. */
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

export interface ImplementedTools {
  type: string;
  providerId: string;
  tools: readonly string[];
}

export interface ArtemisPlatform {
  /** A signed-in account: on the core's pages, or a native client allowed to use Artemis. */
  requirePermissions: () => MiddlewareHandler<ArtemisRouteEnv>;
  /** An account administering the platform's apps, signed in on the core's pages. */
  requireAdministrator: MiddlewareHandler<ArtemisRouteEnv>;
  storage: CoreStorageClient;
  changes: {
    /** Tells the account's Artemis pages what they show under `topic` changed. */
    topic(accountId: string, topic: string): unknown;
    /** Tells every account's: what Artemis can do changed for all. */
    everyone(topic: string): unknown;
  };
  core: {
    /** A request to the core's entity API, acting for the account. */
    forAccount(session: AppSession, path: string, init?: RequestInit): Promise<Response>;
    /** One tool of a type, through the broker: permission checks, provider token, live updates. */
    callTool(
      session: AppSession,
      call: EntityToolCall,
      signal: AbortSignal,
    ): Promise<EntityToolOutcome>;
    /** Which tools of each type each app implements. */
    implementedTools(): ImplementedTools[];
  };
  preferences: { of(accountId: string): { locale: Locale } };
  notifications: {
    post(notification: NotificationInput): void;
    /** What was told under `tag` was seen: it is read. */
    seen(accountId: string, tag: string): void;
  };
  /** The apps an account has: Artemis names them and links them. */
  apps: { listed(accountId: string): { id: string; name: string; url: string }[] };
}

/**
 * Artemis's id where the platform names apps: who acts on entities, whose files and live topics
 * are its own. No app or native client enrolls with it.
 */
export const ARTEMIS_APP_ID = 'artemis';

/**
 * Whether a caller acts as Artemis: the core's own pages (no app), or a native client's token
 * allowed to use it. Never an app's: no manifest may declare `artemis:use`.
 */
export const actsAsArtemis = (appId: string | null, permissions: readonly string[]) =>
  appId === null || permissions.includes('artemis:use');
