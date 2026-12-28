import type { Tint } from '@ismou-workspace/contracts';
import { Swatches } from '@ismou-workspace/ui';
import { type FieldProps, helpOf } from './field-types';

export function ColorField({ field, value, onChange, disabled, error }: FieldProps<'color'>) {
  const note = error ?? helpOf(field);
  return (
    <fieldset disabled={disabled} className="grid gap-1 py-2">
      <span>{field.label}</span>
      {note && <p className="text-grey text-small">{note}</p>}
      <Swatches
        label={field.label}
        value={(value as Tint | null) ?? 'white'}
        onChange={(next) => onChange(next === 'white' ? null : next)}
      />
    </fieldset>
  );
}
