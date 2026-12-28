import type { Approval } from '@ismou-workspace/artemis-contracts';
import {
  type Entity,
  type EntityCard,
  type EntityTypeDefinition,
  type EntityView,
  entityTitleOf,
  entityTypeMessages,
  fillView,
  type Locale,
  type ToolEffect,
} from '@ismou-workspace/contracts';
import { canAllowFor } from '../policy/tool-policy';
import type { ToolSource, TypeTool } from './type-tools';

/*
 * What the person is shown before a tool runs: written by the core from the tool's declaration and
 * what it is given, never from the model's words. Everything that will be sent is in it.
 */

/** The most rows an approval holds. */
const MAX_ROWS = 12;

const WORDS = {
  en: { yes: 'Yes', no: 'No', in: 'In', files: 'Files', more: 'Also' },
  fr: { yes: 'Oui', no: 'Non', in: 'Dans', files: 'Fichiers', more: 'Aussi' },
} as const;

const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export interface Person {
  locale: Locale;
  timeZone: string;
}

function dateFormat({ locale, timeZone }: Person, options: Intl.DateTimeFormatOptions) {
  try {
    return new Intl.DateTimeFormat(locale, { ...options, timeZone });
  } catch {
    return new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' });
  }
}

/** A value of an input or of a thing, as the person reads it. */
export function written(value: unknown, person: Person): string | null {
  if (value === undefined || value === null || value === '') return null;
  const words = WORDS[person.locale];
  if (typeof value === 'boolean') return value ? words.yes : words.no;
  if (typeof value === 'number') return new Intl.NumberFormat(person.locale).format(value);
  if (typeof value === 'string') {
    if (DATE_TIME.test(value) && !Number.isNaN(Date.parse(value))) {
      return dateFormat(person, { dateStyle: 'medium', timeStyle: 'short' }).format(
        new Date(value),
      );
    }
    if (DATE.test(value) && !Number.isNaN(Date.parse(value))) {
      return dateFormat({ ...person, timeZone: 'UTC' }, { dateStyle: 'medium' }).format(
        new Date(value),
      );
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((each) => written(each, person) ?? '').join(', ') || null;
  }
  const entries = Object.entries(value as Record<string, unknown>);
  return entries.map(([key, each]) => `${key}: ${written(each, person) ?? ''}`).join(', ') || null;
}

const recordOf = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};

/** The value at a path of fields (`guests.0.email`). */
const at = (data: unknown, path: string): unknown =>
  path.split('.').reduce<unknown>((value, key) => recordOf(value)[key], data);

/** The field a slot of a view reads, when it reads one. */
function fieldOf(view: EntityView | undefined, slot: string): string | undefined {
  const source = recordOf(view)[slot];
  const first = Array.isArray(source) ? source[0] : source;
  const field = recordOf(first).field;
  return typeof field === 'string' ? field : undefined;
}

/** A card of a tool's preview, or of the thing it acts on, over `data`. */
function cardOver(
  view: EntityView | undefined,
  data: unknown,
  type: EntityTypeDefinition,
  title: string,
  { locale }: Person,
): EntityCard {
  const messages = entityTypeMessages(type, locale);
  return fillView(view, data, {
    type: type.id,
    typeLabel: messages.name,
    texts: messages.texts ?? {},
    title,
    locale,
    pictureUrl: () => undefined,
  });
}

export interface ApprovalOptions {
  tool: TypeTool;
  effect: ToolEffect;
  /** The tool's own input. */
  input: Record<string, unknown>;
  /** The thing it acts on. */
  target: Entity | undefined;
  /** Where it puts what it makes. */
  parentTitle: string | undefined;
  source: ToolSource;
  fileNames: readonly string[];
  canEdit: boolean;
  person: Person;
}

/** One row per thing given: the preview's slots first, then every other field of the input. */
function rowsOf({ tool, input, target, parentTitle, fileNames, person }: ApprovalOptions) {
  const { type, definition } = tool;
  const words = WORDS[person.locale];
  const labels = recordOf(entityTypeMessages(type, person.locale).fields);
  const slots = Object.keys(recordOf(definition.preview)).filter((slot) => slot !== 'shape');
  const titleField = fieldOf(definition.preview, 'title');
  const fromSlots = new Map<string, string>();
  for (const slot of slots) {
    const field = fieldOf(definition.preview, slot);
    if (field) fromSlots.set(field.split('.')[0] as string, slot);
  }
  const names = [
    ...[...fromSlots.keys()].filter((name) => Object.hasOwn(input, name)),
    ...Object.keys(input).filter((name) => !fromSlots.has(name)),
  ];
  const rows = names.flatMap((name) => {
    // The title heads the card: it is not said twice.
    if (name === titleField) return [];
    const slot = fromSlots.get(name);
    const beforeField = slot ? (fieldOf(type.view, slot) ?? name) : name;
    const before = target ? written(at(target.data, beforeField), person) : null;
    const after = written(input[name], person);
    if (before === after) return [];
    const label = labels[name];
    return [{ label: typeof label === 'string' ? label : name, before, after }];
  });
  if (parentTitle) rows.push({ label: words.in, before: null, after: parentTitle });
  if (fileNames.length > 0) {
    rows.push({ label: words.files, before: null, after: fileNames.join(', ') });
  }
  if (rows.length <= MAX_ROWS) return rows;
  // Nothing sent is left out: what is past the last row shares it.
  const rest = rows.slice(MAX_ROWS - 1);
  return [
    ...rows.slice(0, MAX_ROWS - 1),
    {
      label: words.more,
      before: null,
      after: rest.map(({ label, after }) => `${label}: ${after ?? ''}`).join('\n'),
    },
  ];
}

export function approvalOf(options: ApprovalOptions): Approval {
  const { tool, effect, input, target, source, canEdit, person } = options;
  const { type, definition } = tool;
  const messages = entityTypeMessages(type, person.locale);
  const targetTitle = target ? entityTitleOf(type, target.data) : '';
  const card = definition.preview
    ? cardOver(definition.preview, input, type, targetTitle, person)
    : cardOver(
        target ? type.view : undefined,
        target?.data ?? input,
        type,
        targetTitle || entityTitleOf(type, input),
        person,
      );
  const toField = fieldOf(definition.preview, 'to');
  const title =
    targetTitle || entityTitleOf(type, input) || ('title' in card ? card.title : '') || '';
  return {
    kind:
      effect === 'send' && definition.preview?.shape === 'message' ? 'proposal' : 'confirmation',
    effect,
    tool: tool.name,
    toolName: messages.tools?.[tool.tool]?.name ?? tool.name,
    type: type.id,
    typeName: messages.name,
    app: { id: source.providerId, name: source.name, iconUrl: source.iconUrl },
    title,
    recipients: toField ? written(at(input, toField), person) : null,
    adds: target === undefined,
    card,
    rows: rowsOf(options),
    canAllowRest: canAllowFor(effect),
    canAlwaysAllow: canAllowFor(effect),
    canEdit,
  };
}
