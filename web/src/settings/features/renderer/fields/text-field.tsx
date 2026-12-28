import { Field, TextArea } from '@ismou-workspace/ui';
import { type FieldProps, helpOf } from './field-types';
import { useTyped } from './typed';

const INPUT_TYPES = { email: 'email', url: 'url', host: 'text', code: 'text', plain: 'text' };

export function TextField({ field, value, onChange, mode, disabled, error }: FieldProps<'text'>) {
  const typed = useTyped(typeof value === 'string' ? value : '', mode, onChange);
  const shared = {
    label: field.label,
    help: helpOf(field),
    error,
    disabled,
    placeholder: field.placeholder,
    maxLength: field.maxLength,
    required: field.required,
    ...typed,
  };
  if ((field.lines ?? 1) > 1) return <TextArea {...shared} rows={field.lines} />;
  return (
    <Field
      {...shared}
      type={INPUT_TYPES[field.format ?? 'plain']}
      spellCheck={field.format ? false : undefined}
      autoComplete="off"
    />
  );
}
