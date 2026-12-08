import { randomUUID } from 'node:crypto';
import { CHANGE_EVENTS, CHANGE_LIMITS } from '@ismou-workspace/contracts';
import type { Logger } from '@ismou-workspace/server-kit';

/** How often every open stream's token is checked again (revoked, signed out). */
const STREAM_CHECK_MS = 30_000;

type ChangeEvent = (typeof CHANGE_EVENTS)[keyof typeof CHANGE_EVENTS];

/** Who a notice is for: every condition given must hold for a stream to get it. */
export interface NoticeAudience {
  /** The accounts that may hear it; every account when left out. */
  accountIds?: ReadonlySet<string>;
  /** Only the streams opened through this app (a topic is the app's own). */
  appId?: string;
  /** Only the streams whose scope holds it (an entity type's `read`). */
  permission?: string;
}

/** A stream opened by a page, through its app's relay, for an account. */
export interface StreamClient {
  accountId: string;
  /** The app whose token opened it. */
  appId: string;
  /** What the token allows the app, as far as the account holds it. */
  scope: ReadonlySet<string>;
  /** The access token: checked again while the stream is open. */
  token: string;
  /** When the token expires: the stream ends then, and the page opens another. */
  expiresAt: Date;
  /** Writes to the stream (server-sent events, already formatted). */
  write(chunk: string): void;
  /** Ends the stream. */
  end(): void;
}

interface Notice {
  seq: number;
  at: number;
  event: ChangeEvent;
  data: string;
  audience: NoticeAudience;
}

interface OpenStream extends StreamClient {
  openedAt: number;
  expiry: ReturnType<typeof setTimeout>;
}

export interface ChangeHubOptions {
  /** Whether an access token is still valid (unexpired, never revoked). */
  isTokenValid(token: string): Promise<boolean>;
  logger: Logger;
  now?: () => number;
}

const hears = (stream: StreamClient, { accountIds, appId, permission }: NoticeAudience) =>
  (!accountIds || accountIds.has(stream.accountId)) &&
  (!appId || stream.appId === appId) &&
  (!permission || stream.scope.has(permission));

/** One server-sent event: its id, its name, its data on one line. */
const formatEvent = (id: string, event: string, data: string) =>
  `id: ${id}\nevent: ${event}\ndata: ${data}\n\n`;

/**
 * The streams of changes the pages keep open, and the notices they hear (see
 * docs/architecture/live-updates.md in the SDK), in memory: the core is one process. A notice goes
 * at once to every open stream of its audience, and is kept a while for the streams resuming.
 */
export function createChangeHub({ isTokenValid, logger, now = Date.now }: ChangeHubOptions) {
  /** This run of the core: an event id of another run can't be resumed. */
  const boot = randomUUID().slice(0, 8);
  const streams = new Set<OpenStream>();
  const recent: Notice[] = [];
  let seq = 0;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let check: ReturnType<typeof setInterval> | undefined;

  const position = () => `${boot}.${seq}`;

  function close(stream: OpenStream) {
    if (!streams.delete(stream)) return;
    clearTimeout(stream.expiry);
    try {
      stream.end();
    } catch {
      // Already gone with its connection.
    }
    if (!streams.size) {
      clearInterval(heartbeat);
      clearInterval(check);
      heartbeat = undefined;
      check = undefined;
    }
  }

  function write(stream: OpenStream, chunk: string) {
    try {
      stream.write(chunk);
    } catch {
      close(stream);
    }
  }

  /** Drops what is too old to resume from. */
  function trim() {
    const oldest = now() - CHANGE_LIMITS.replayMs;
    while (
      recent.length > CHANGE_LIMITS.replayNotices ||
      (recent[0] !== undefined && recent[0].at < oldest)
    ) {
      recent.shift();
    }
  }

  /**
   * What a stream resuming after `lastEventId` missed, or `undefined` when the core can't tell
   * (another run, or too long ago): the page then reads everything again.
   */
  function missedSince(lastEventId: string): Notice[] | undefined {
    const [eventBoot, eventSeq] = lastEventId.split('.');
    const after = Number(eventSeq);
    if (eventBoot !== boot || !Number.isInteger(after) || after > seq) return undefined;
    trim();
    const first = recent[0]?.seq ?? seq + 1;
    // Notices between the one heard and the oldest kept are lost.
    if (after < first - 1) return undefined;
    return recent.filter((notice) => notice.seq > after);
  }

  /** Ends the streams whose token was revoked (signed out, the app's grant ended). */
  async function checkTokens() {
    for (const stream of [...streams]) {
      try {
        if (!(await isTokenValid(stream.token))) close(stream);
      } catch (error) {
        logger.warn({ err: error }, 'A stream’s token could not be checked');
      }
    }
  }

  function startTimers() {
    heartbeat ??= setInterval(() => {
      for (const stream of [...streams]) write(stream, ': ping\n\n');
    }, CHANGE_LIMITS.heartbeatMs);
    heartbeat.unref?.();
    check ??= setInterval(() => void checkTokens(), STREAM_CHECK_MS);
    check.unref?.();
  }

  return {
    /**
     * Opens a stream: what it missed since `lastEventId` first (or a `reset`), then where it
     * stands, then every notice it hears. Past the streams one account may keep open through one
     * app, its oldest ends. Returns what closes it.
     */
    open(client: StreamClient, lastEventId: string | undefined): () => void {
      const stream: OpenStream = {
        ...client,
        openedAt: now(),
        expiry: setTimeout(() => close(stream), Math.max(0, client.expiresAt.getTime() - now())),
      };
      stream.expiry.unref?.();
      const siblings = [...streams]
        .filter((open) => open.accountId === client.accountId && open.appId === client.appId)
        .sort((left, right) => left.openedAt - right.openedAt);
      for (const sibling of siblings.slice(
        0,
        Math.max(0, siblings.length + 1 - CHANGE_LIMITS.streamsPerAccountApp),
      )) {
        close(sibling);
      }
      streams.add(stream);
      startTimers();

      if (lastEventId) {
        const missed = missedSince(lastEventId);
        if (missed) {
          for (const notice of missed) {
            if (hears(stream, notice.audience)) {
              write(stream, formatEvent(`${boot}.${notice.seq}`, notice.event, notice.data));
            }
          }
        } else {
          write(stream, formatEvent(position(), CHANGE_EVENTS.reset, '{}'));
        }
      }
      // Where it stands: a page that heard nothing yet resumes from here.
      write(stream, `id: ${position()}\n\n`);
      return () => close(stream);
    },

    /** Sends a notice to every open stream of its audience, and keeps it for those resuming. */
    publish(audience: NoticeAudience, event: ChangeEvent, data: unknown) {
      seq += 1;
      const notice: Notice = { seq, at: now(), event, data: JSON.stringify(data), audience };
      recent.push(notice);
      trim();
      const chunk = formatEvent(position(), event, notice.data);
      for (const stream of [...streams]) {
        if (hears(stream, audience)) write(stream, chunk);
      }
    },

    /** Ends every stream of an account (its grants revoked: deleted, its permissions changed). */
    closeAccount(accountId: string) {
      for (const stream of [...streams]) if (stream.accountId === accountId) close(stream);
    },

    /** Ends every stream opened through an app (revoked, enrolled again, its permissions changed). */
    closeApp(appId: string) {
      for (const stream of [...streams]) if (stream.appId === appId) close(stream);
    },

    /** Ends every stream: the core is shutting down. */
    closeAll() {
      for (const stream of [...streams]) close(stream);
    },

    /** How many streams are open (tests). */
    size: () => streams.size,
  };
}

export type ChangeHub = ReturnType<typeof createChangeHub>;
