import { Switch } from '@ismou-workspace/ui';
import { type FieldProps, helpOf } from './field-types';

export function ToggleField({ field, value, onChange, disabled, error }: FieldProps<'toggle'>) {
  return (
    <Switch
      label={field.label}
      hint={error ?? helpOf(field)}
      checked={value === true}
      disabled={disabled}
      onCheckedChange={onChange}
    />
  );
}
