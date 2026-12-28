import { useUndoable } from '@ismou-workspace/app-react';
import type {
  ArtemisUIMessage,
  AttachedEntity,
  TurnInput,
} from '@ismou-workspace/artemis-contracts';
import {
  attachedEntitiesOf,
  attachedFilesOf,
  type ConversationPages,
  fileIdOf,
  isRunning,
  type SteerMessage,
  textOf,
  useSelectBranch,
  useSendTurn,
  useSteers,
  useStopTurn,
  useTurn,
} from '@ismou-workspace/artemis-contracts/client';
import { useEffect, useState } from 'react';
import { useArtemisMessages } from '../../translations';

/** What the person sends: a message, or nothing more than a ready question. */
export interface Say {
  text: string;
  fileIds?: string[];
  entities?: AttachedEntity[];
}

/** What was sent from this page, drawn before the server's copy of the conversation holds it. */
interface Sent {
  conversationId: string | undefined;
  parentId: string | null;
  /** The message the version shown is cut at: the one edited, or written again. */
  cutAt?: string;
  message?: ArtemisUIMessage;
  /** The person's messages held when it was sent: none of them is it. */
  before: ReadonlySet<string>;
  /** The server has not taken it yet. */
  pending: boolean;
}

/** The files and things a message was sent with, to send again with a new text. */
function editOf(message: ArtemisUIMessage, text: string): TurnInput {
  return {
    kind: 'message',
    parentId: message.metadata?.parentId ?? null,
    text,
    fileIds: attachedFilesOf(message.parts).flatMap((file) => fileIdOf(file.url) ?? []),
    entities: attachedEntitiesOf(message.parts).map(({ type, providerId, ownerId, id, via }) => ({
      type,
      providerId,
      ownerId,
      id,
      via,
    })),
  };
}

const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

function personMessage(
  parentId: string | null,
  text: string,
  base?: ArtemisUIMessage,
): ArtemisUIMessage {
  const id = `sent-${crypto.randomUUID()}`;
  const attached = base?.parts.filter((part) => part.type !== 'text') ?? [];
  return {
    id,
    role: 'user',
    parts: [...attached, ...(text === '' ? [] : [{ type: 'text' as const, text }])],
    metadata: { parentId, versionIds: [id], createdAt: new Date().toISOString() },
  };
}

export interface ThreadSessionOptions {
  /** None for a conversation not started yet. */
  conversationId: string | undefined;
  pages: ConversationPages;
  /** A new conversation got its id. */
  onStarted: (conversationId: string) => void;
}

/**
 * The conversation as the page shows it (what the server keeps, what was just sent, the answer
 * being written) and everything that can be said to it. The composer sends through `say`.
 */
export function useThreadSession({ conversationId, pages, onStarted }: ThreadSessionOptions) {
  const t = useArtemisMessages();
  const { done } = useUndoable();
  const held = pages.messages;
  const { running, answer } = useTurn(conversationId, isRunning(held.at(-1)));
  const [state, setState] = useState<Sent>();
  const sent = state && state.conversationId === conversationId ? state : undefined;
  const send = useSendTurn(conversationId, (id) => {
    setState((current) => current && { ...current, conversationId: id });
    onStarted(id);
  });
  const stop = useStopTurn();
  const selectBranch = useSelectBranch();
  const steers = useSteers(conversationId, running, answer?.parts ?? []);

  const arrived =
    sent?.message !== undefined &&
    held.some(
      (message) =>
        message.role === 'user' &&
        !sent.before.has(message.id) &&
        (message.metadata?.parentId ?? null) === sent.parentId,
    );
  useEffect(() => {
    if (arrived) setState(undefined);
  }, [arrived]);

  let messages = held;
  if (sent && !arrived) {
    const cut = sent.cutAt === undefined ? -1 : held.findIndex(({ id }) => id === sent.cutAt);
    messages = [...(cut < 0 ? held : held.slice(0, cut)), ...(sent.message ? [sent.message] : [])];
  }
  if (answer) {
    messages = messages.some(({ id }) => id === answer.id)
      ? messages.map((message) => (message.id === answer.id ? answer : message))
      : [...messages, answer];
  }
  const pending = sent?.pending === true;
  const busy = running || pending;

  /** Sends a turn, drawn at once; refused, it leaves the thread and the error is thrown. */
  async function turn(input: TurnInput, drawn: Pick<Sent, 'parentId' | 'cutAt' | 'message'>) {
    setState({
      ...drawn,
      conversationId,
      before: new Set(held.filter(({ role }) => role === 'user').map(({ id }) => id)),
      pending: true,
    });
    try {
      await send.mutateAsync(input);
      setState((current) => current && { ...current, pending: false });
    } catch (error) {
      setState(undefined);
      throw error;
    }
  }

  const failed = () => done({ message: t.sendFailed });

  return {
    messages,
    answer,
    running: busy,
    /** The message sent is still on its way. */
    pending,
    /** Sent while she answers, waiting for her step to end. */
    queued: steers.pending,
    /** Rejects when the server refuses it: the composer then takes the text back. */
    async say({ text, fileIds = [], entities = [] }: Say): Promise<void> {
      if (running && conversationId !== undefined) {
        const steer: SteerMessage = { text, fileIds, entities };
        return steers.send(steer);
      }
      if (pending) throw new Error('A message is on its way.');
      const parentId = messages.at(-1)?.id ?? null;
      await turn(
        { kind: 'message', parentId, text, fileIds, entities, timeZone: timeZone() },
        { parentId, message: personMessage(parentId, text) },
      );
    },
    /** A new version of a message; `false` when refused. */
    async edit(message: ArtemisUIMessage, text: string): Promise<boolean> {
      if (textOf(message.parts) === text) return true;
      const parentId = message.metadata?.parentId ?? null;
      try {
        await turn({ ...editOf(message, text), timeZone: timeZone() } as TurnInput, {
          parentId,
          cutAt: message.id,
          message: personMessage(parentId, text, message),
        });
        return true;
      } catch {
        failed();
        return false;
      }
    },
    regenerate(messageId: string) {
      void turn({ kind: 'retry', messageId }, { parentId: null, cutAt: messageId }).catch(failed);
    },
    stop() {
      if (conversationId === undefined) return;
      stop.mutate(conversationId, { onError: () => done({ message: t.stopFailed }) });
    },
    showVersion(messageId: string) {
      if (conversationId !== undefined) selectBranch.mutate({ conversationId, messageId });
    },
  };
}

export type ThreadSession = ReturnType<typeof useThreadSession>;
