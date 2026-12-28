import {
  type SettingsBlock,
  type SettingsField,
  type SettingsForm,
  type SettingsValue,
  settingsWhenHolds,
} from '@ismou-workspace/contracts';

export type KnownField = Exclude<SettingsField, { kind: 'unsupported' }>;

/** What a form has typed, by field id. A secret or a file left alone is not there. */
export type FormValues = Record<string, SettingsValue | undefined>;

/** Where a field sits: on the page, or on an item of a list. */
export const fieldKey = (id: string, item?: { list: string; item: string }) =>
  item ? `${item.list}/${item.item}/${id}` : id;

/** Every field of these blocks, in order, with the conditions of the sections holding it. */
export function fieldsIn(
  blocks: readonly SettingsBlock[],
  conditions: NonNullable<Extract<SettingsBlock, { block: 'section' }>['when']>[] = [],
): { field: KnownField; conditions: typeof conditions }[] {
  return blocks.flatMap((block) => {
    switch (block.block) {
      case 'section': {
        const inner = block.when ? [...conditions, block.when] : conditions;
        const own = (block.fields ?? []).flatMap((field) =>
          field.kind === 'unsupported'
            ? []
            : [{ field, conditions: field.when ? [...inner, field.when] : inner }],
        );
        return [...own, ...fieldsIn(block.blocks ?? [], inner)];
      }
      case 'more':
        return fieldsIn(block.blocks, conditions);
      case 'views':
        return block.views.flatMap((view) => fieldsIn(view.blocks, conditions));
      default:
        return [];
    }
  });
}

/** The values the conditions read: what is typed, else what the field holds. */
export function valuesOf(blocks: readonly SettingsBlock[], typed: FormValues): FormValues {
  const values: FormValues = {};
  for (const { field } of fieldsIn(blocks)) {
    if ('value' in field) values[field.id] = field.value as SettingsValue;
  }
  return { ...values, ...typed };
}

const isEmpty = (value: SettingsValue | undefined) =>
  value === undefined ||
  value === null ||
  value === '' ||
  (Array.isArray(value) && value.length === 0);

/** What a form sends, and the required fields it left empty. */
export function formInput(
  form: SettingsForm,
  typed: FormValues,
  files: Record<string, File>,
): { input: Record<string, SettingsValue>; files: Record<string, File>; missing: string[] } {
  const values = valuesOf(form.blocks, typed);
  const input: Record<string, SettingsValue> = {};
  const sent: Record<string, File> = {};
  const missing: string[] = [];
  for (const { field, conditions } of fieldsIn(form.blocks)) {
    if (field.kind === 'info' || field.disabled) continue;
    if (!conditions.every((condition) => settingsWhenHolds(condition, values))) continue;
    if (field.kind === 'file') {
      const file = files[field.id];
      if (file) sent[field.id] = file;
      else if (field.required) missing.push(field.id);
      continue;
    }
    if (field.kind === 'secret') {
      const value = typed[field.id];
      if (value) input[field.id] = value;
      // Emptied, a kept secret is forgotten.
      else if (value === '' && field.set) input[field.id] = null;
      if (field.required && !field.set && !value) missing.push(field.id);
      continue;
    }
    const value = values[field.id];
    if (field.required && isEmpty(value)) missing.push(field.id);
    if (value !== undefined) input[field.id] = value;
  }
  return { input, files: sent, missing };
}
