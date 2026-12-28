import { Field } from '@ismou-workspace/ui';
import { useMessages } from '../../../../translations';
import { useRenderer } from '../renderer-context';
import { type FieldProps, helpOf } from './field-types';
import { useTyped } from './typed';

export function SecretField({
  field,
  value,
  onChange,
  mode,
  disabled,
  error,
}: FieldProps<'secret'>) {
  const t = useMessages().renderer;
  const { appName } = useRenderer();
  const typed = useTyped(typeof value === 'string' ? value : '', mode, (text) => {
    // Emptied, a kept secret is forgotten; left alone, nothing is sent.
    if (text || field.set || mode === 'form') onChange(text || (mode === 'page' ? null : ''));
  });
  const help = [helpOf(field), appName && t.goesTo(appName)].filter(Boolean).join(' ');
  return (
    <Field
      label={field.label}
      type="password"
      help={help || undefined}
      error={error}
      disabled={disabled}
      placeholder={
        field.set
          ? `••••${field.lastCharacters ? ` ${field.lastCharacters}` : ''}`
          : field.placeholder
      }
      autoComplete="new-password"
      {...typed}
    />
  );
}
