import { DatePicker, Field } from '@ismou-workspace/ui';
import { type FieldProps, helpOf } from './field-types';
import { useTyped } from './typed';

const pad = (value: number) => String(value).padStart(2, '0');

const dayOf = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** An instant as a `datetime-local` input writes it. */
function localOf(instant: string): string {
  const date = new Date(instant);
  return `${dayOf(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** What a `datetime-local` input wrote, with this browser's offset. */
function instantOf(local: string): string {
  const offset = -new Date(local).getTimezoneOffset();
  const sign = offset < 0 ? '-' : '+';
  const size = Math.abs(offset);
  return `${local}:00${sign}${pad(Math.floor(size / 60))}:${pad(size % 60)}`;
}

export function DateField({ field, value, onChange, mode, disabled, error }: FieldProps<'date'>) {
  const text = typeof value === 'string' ? value : '';
  const datetime = field.precision === 'datetime';
  const typed = useTyped(datetime && text ? localOf(text) : text, mode, (next) =>
    onChange(next === '' ? null : datetime ? instantOf(next) : next),
  );
  if (field.precision === 'day') {
    return (
      <DatePicker
        label={field.label}
        help={helpOf(field)}
        error={error}
        disabled={disabled}
        value={text ? new Date(`${text}T00:00`) : undefined}
        onChange={(day) => onChange(dayOf(day))}
      />
    );
  }
  return (
    <Field
      label={field.label}
      type={datetime ? 'datetime-local' : 'time'}
      help={helpOf(field)}
      error={error}
      disabled={disabled}
      {...typed}
    />
  );
}
