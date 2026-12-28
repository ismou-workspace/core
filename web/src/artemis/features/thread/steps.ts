import {
  type ArtemisUIMessage,
  isToolPart,
  partTiming,
  type Source,
  TOOL_NAMES,
  toolNameOf,
} from '@ismou-workspace/artemis-contracts';
import {
  describeToolStep,
  type ToolStepIcon,
  type ToolStepMessages,
  type TypePlural,
  toolInputOf,
  toolResultOf,
} from '@ismou-workspace/artemis-contracts/client';
import type { ArtemisMessages } from '../../translations';

/** One thing an answer did, on its way: a thought, a tool, a writing. Times in seconds. */
export interface Step {
  id: string;
  icon: ToolStepIcon | 'thought';
  label: string;
  /** The words of the line saying how long it took. */
  kind: 'thought' | 'wrote' | 'tool';
  at: number;
  took: number;
  open: boolean;
  thought?: string;
  command?: string;
  output?: string;
  error?: string;
  files?: string[];
  sources?: Source[];
}

/** Tools that show nothing of their own: a message, a reaction. */
const SILENT: ReadonlySet<string> = new Set([TOOL_NAMES.sendMessage, TOOL_NAMES.react]);

export function stepsOf(
  message: ArtemisUIMessage,
  t: ArtemisMessages,
  words: ToolStepMessages,
  plural: TypePlural,
  now = Date.now(),
): Step[] {
  let origin: number | undefined;
  return message.parts.flatMap((part, index): Step[] => {
    const tool = isToolPart(part);
    if (!tool && part.type !== 'reasoning' && part.type !== 'text') return [];
    if (tool && SILENT.has(toolNameOf(part))) return [];
    const { startedAt, endedAt } = partTiming(part);
    if (!startedAt) return [];
    const start = Date.parse(startedAt);
    origin ??= start;
    const open = !endedAt && message.metadata?.status === 'running';
    const end = endedAt ? Date.parse(endedAt) : open ? now : start;
    const base = {
      id: `${message.id}:${index}`,
      at: (start - origin) / 1000,
      took: Math.max(0, end - start) / 1000,
      open,
    };
    if (part.type === 'reasoning') {
      return [{ ...base, icon: 'thought', kind: 'thought', label: t.thought, thought: part.text }];
    }
    if (part.type === 'text') return [{ ...base, icon: 'write', kind: 'wrote', label: t.wrote }];
    const described = describeToolStep(part, words, plural);
    const result = toolResultOf(part);
    const command = described.code ?? toolInputOf(part).command;
    const error = part.state === 'output-error' ? part.errorText : result?.error;
    return [
      {
        ...base,
        icon: described.icon,
        kind: 'tool',
        label: described.title || t.usedTool,
        ...(typeof command === 'string' && { command }),
        ...(result?.output && { output: result.output }),
        ...(error && { error }),
        ...(result?.files.length && { files: result.files.map(({ name }) => name) }),
        ...(result?.sources.length && { sources: result.sources }),
      },
    ];
  });
}

export const secondsText = (seconds: number, locale: string) =>
  `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(seconds)} s`;

const lowerFirst = (text: string) => text.charAt(0).toLocaleLowerCase() + text.slice(1);

/** "Thought for 0.9 s, read “X” for 0.3 s, wrote for 0.7 s". */
export function summaryOf(steps: readonly Step[], t: ArtemisMessages, locale: string): string {
  return steps
    .map((step, index) => {
      const took = secondsText(step.took, locale);
      const phrase =
        step.kind === 'thought'
          ? t.thoughtFor(took)
          : step.kind === 'wrote'
            ? t.wroteFor(took)
            : t.stepFor(step.label, took);
      return index === 0 ? phrase : lowerFirst(phrase);
    })
    .join(', ');
}
