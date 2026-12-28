import { useLocale } from '@ismou-workspace/translations/react';
import { Field, Slider, Stepper } from '@ismou-workspace/ui';
import { type FieldProps, helpOf } from './field-types';
import { useTyped } from './typed';

const SIZES = [
  { factor: 1e9, unit: 'gigabyte' },
  { factor: 1e6, unit: 'megabyte' },
  { factor: 1e3, unit: 'kilobyte' },
  { factor: 1, unit: 'byte' },
] as const;

/** A size is written in the unit that reads best; the value stays in bytes. */
function scaleOf(bytes: number | undefined) {
  return SIZES.find(({ factor }) => (bytes ?? 0) >= factor) ?? SIZES[0];
}

export function NumberField({
  field,
  value,
  onChange,
  mode,
  disabled,
  error,
}: FieldProps<'number'>) {
  const locale = useLocale();
  const number = typeof value === 'number' ? value : undefined;
  const size = field.unit === 'bytes' ? scaleOf(number ?? field.max) : undefined;
  const factor = size?.factor ?? 1;
  const unit =
    size !== undefined
      ? new Intl.NumberFormat(locale, { style: 'unit', unit: size.unit, unitDisplay: 'short' })
          .formatToParts(1)
          .find(({ type }) => type === 'unit')?.value
      : field.unit === 'percent'
        ? '%'
        : field.unit === 'currency'
          ? field.currency
          : field.unit;
  const written = number === undefined ? '' : String(Math.round((number / factor) * 100) / 100);
  const typed = useTyped(written, mode, (text) => {
    const parsed = Number(text.replace(',', '.'));
    if (text.trim() === '') onChange(null);
    else if (Number.isFinite(parsed)) onChange(Math.round(parsed * factor * 100) / 100);
  });
  const help = helpOf(field);
  const note = error ?? help;
  const { min, max, step } = field;
  if (field.approximate && min !== undefined && max !== undefined) {
    return (
      <div>
        <span>
          {field.label}
          {number !== undefined && ` · ${written}${unit ? ` ${unit}` : ''}`}
        </span>
        <Slider
          label={field.label}
          value={number ?? min}
          min={min}
          max={max}
          step={step}
          disabled={disabled}
          onChange={onChange}
        />
        {note && <p className="text-grey text-small">{note}</p>}
      </div>
    );
  }
  const counted =
    size === undefined &&
    field.unit !== 'currency' &&
    Number.isInteger(step ?? 1) &&
    min !== undefined &&
    max !== undefined &&
    max - min <= 100;
  if (counted && !disabled) {
    return (
      <div className="flex min-h-14 flex-wrap items-center justify-between gap-2">
        <span>
          {field.label}
          {note && <small className="block text-grey text-small">{note}</small>}
        </span>
        <Stepper
          label={field.label}
          value={number ?? min}
          min={min}
          max={max}
          step={step}
          format={(count) => (unit ? `${count} ${unit}` : String(count))}
          onChange={onChange}
        />
      </div>
    );
  }
  return (
    <Field
      label={field.label}
      inputMode="decimal"
      help={help}
      error={error}
      disabled={disabled}
      placeholder={field.placeholder}
      suffix={unit}
      {...typed}
    />
  );
}
