import { type ArtemisUIMessage, isToolPart, partTiming, TOOL_NAMES, toolNameOf } from '../index.ts';
import { toolStatusOf } from './message-parts.ts';
import type { ArtemisClientMessages } from './messages/index.ts';

/**
 * The line under her name while she answers: what the answer is doing now. A client that shows no
 * progress says `thinking` in its place, and `offline` while she is asleep.
 */
export function activityOf(
  message: ArtemisUIMessage | undefined,
  t: ArtemisClientMessages['activity'],
): string {
  const last = message?.parts.findLast(
    (part) => part.type === 'text' || part.type === 'reasoning' || isToolPart(part),
  );
  if (!last || last.type === 'reasoning') return t.thinking;
  if (last.type === 'text') return t.writing;
  if (!isToolPart(last) || toolStatusOf(last) !== 'running') return t.thinking;
  const { subject } = partTiming(last);
  switch (toolNameOf(last)) {
    case TOOL_NAMES.webSearch:
    case TOOL_NAMES.findEntities:
      return t.searching;
    case TOOL_NAMES.webFetch:
    case TOOL_NAMES.readEntity:
    case TOOL_NAMES.openFile:
      return subject ? t.reading(subject) : t.readingSomething;
    case TOOL_NAMES.generateImage:
      return t.drawing;
    case TOOL_NAMES.bash:
    case TOOL_NAMES.read:
    case TOOL_NAMES.write:
    case TOOL_NAMES.edit:
      return t.computer;
    case TOOL_NAMES.sendMessage:
      return t.writing;
    default:
      return t.thinking;
  }
}
