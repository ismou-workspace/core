import {
  MEMORY_PERSONA_FILE,
  MEMORY_PROFILE_FILE,
  TOOL_NAMES,
} from '@ismou-workspace/artemis-contracts';
import type { MessageRecord } from '../conversations/message.repository';
import type { Steer } from '../conversations/message-content';
import { addressesIn, createSeenAddresses } from '../web/seen-addresses';

/** Artemis's own tools whose results someone else may have written. */
const READING_TOOLS: ReadonlySet<string> = new Set([
  TOOL_NAMES.findEntities,
  TOOL_NAMES.readEntity,
  TOOL_NAMES.openFile,
  TOOL_NAMES.webSearch,
  TOOL_NAMES.webFetch,
  TOOL_NAMES.bash,
  TOOL_NAMES.read,
  TOOL_NAMES.pageAction,
]);

const OWN_TOOLS: ReadonlySet<string> = new Set(Object.values(TOOL_NAMES));

/** A type's tool is an app's answer: read too. */
const reads = (tool: string) => READING_TOOLS.has(tool) || !OWN_TOOLS.has(tool);

const steerCarriesContent = (steer: Steer) => steer.fileIds.length > 0 || steer.entities.length > 0;

/** Whether a call read a file of memory among those holding outside words. */
const readsMemory = (block: { name: string; input?: unknown }, outside: ReadonlySet<string>) =>
  block.name === TOOL_NAMES.memoryRead &&
  outside.has(String((block.input as { file?: unknown } | undefined)?.file ?? '').normalize());

/** Whether a message holds what someone else may have written. */
function holdsOutside(message: MessageRecord, memory: ReadonlySet<string>): boolean {
  if (message.author === 'person') {
    const { attachments, entities, page, fromMain } = message.content;
    // What the main chat held may have been read there: it comes along.
    return (
      attachments.length > 0 || (entities?.length ?? 0) > 0 || page !== undefined || !!fromMain
    );
  }
  return message.content.steps.some(
    (step) =>
      (step.steers ?? []).some(steerCarriesContent) ||
      step.blocks.some(
        (block) =>
          block.type === 'server_tool_use' ||
          (block.type === 'tool_use' && (reads(block.name) || readsMemory(block, memory))),
      ),
  );
}

const writtenIn = (message: MessageRecord): string[] =>
  message.author === 'person'
    ? [message.content.text]
    : message.content.steps.flatMap((step) => (step.steers ?? []).map(({ text }) => text));

/**
 * What one answer knows of where its words come from. `readOutside` turns true once something
 * someone else may have written is in front of the model (a mail, an event, a file, a page), in
 * this answer or earlier in the conversation, since the model is given it all, or in its memory:
 * it stays so until the answer ends.
 */
export function createAnswerGuard(
  path: readonly MessageRecord[],
  /** The files of memory written after outside content was read. */
  memory: ReadonlySet<string> = new Set(),
  keepAddress?: (address: string) => void,
) {
  // The persona and the profile are given whole to every conversation.
  let readOutside =
    [MEMORY_PERSONA_FILE, MEMORY_PROFILE_FILE].some((name) => memory.has(name)) ||
    path.some((message) => holdsOutside(message, memory));
  const addresses = createSeenAddresses(keepAddress);
  const person = (text: string) => {
    for (const address of addressesIn(text)) addresses.add(address);
  };
  for (const message of path) for (const text of writtenIn(message)) person(text);

  return {
    get readOutside() {
      return readOutside;
    },
    markRead(): void {
      readOutside = true;
    },
    /** A tool ran: its results may hold anything. */
    ran(tool: string): void {
      if (reads(tool)) readOutside = true;
    },
    /** What the person wrote while the answer went on. */
    steered(steers: readonly Steer[]): void {
      for (const steer of steers) {
        person(steer.text);
        if (steerCarriesContent(steer)) readOutside = true;
      }
    },
    /** A page a search found, or one read. */
    found: (address: string) => addresses.add(address),
    mayFetch: (address: string) => !readOutside || addresses.has(address),
  };
}

export type AnswerGuard = ReturnType<typeof createAnswerGuard>;
