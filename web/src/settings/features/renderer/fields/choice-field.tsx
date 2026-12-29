import type { SettingsOption } from '@ismou-workspace/contracts';
import { Segments, Select } from '@ismou-workspace/ui';
import { useMedia } from '../use-media';
import { type FieldProps, helpOf } from './field-types';
import { SearchOptions } from './search-options';

/** Fewer than four short ones, under 27 characters in all, sit side by side; longer ones are a menu. */
const asSegments = (options: SettingsOption[]) =>
  options.length >= 2 &&
  options.length < 4 &&
  options.every((one) => !one.hint && !one.media && !one.group && !one.disabled) &&
  options.reduce((total, one) => total + one.label.length, 0) < 27;

export function ChoiceField({
  field,
  value,
  onChange,
  disabled,
  error,
  form,
}: FieldProps<'choice'> | FieldProps<'app'>) {
  const media = useMedia(field.options.map((option) => option.media));
  const picked = typeof value === 'string' ? value : undefined;
  if ('search' in field && field.search) {
    return (
      <SearchOptions
        field={field.id}
        form={form}
        label={field.label}
        picked={picked === undefined ? [] : [picked]}
        held={field.options}
        multiple={false}
        disabled={disabled}
        help={helpOf(field)}
        error={error}
        onPick={([one]) => onChange(one ?? null)}
      />
    );
  }
  if (!disabled && asSegments(field.options)) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>
          {field.label}
          {(error ?? field.hint) && (
            <small className="block text-grey text-small">{error ?? field.hint}</small>
          )}
        </span>
        <Segments
          label={field.label}
          options={field.options}
          value={picked ?? ''}
          onChange={onChange}
        />
      </div>
    );
  }
  return (
    <Select
      label={field.label}
      help={helpOf(field)}
      error={error}
      disabled={disabled}
      empty={field.placeholder}
      value={picked}
      options={field.options.map((option) => {
        const picture = media(option.media);
        const hint = option.disabled ?? [option.group, option.hint].filter(Boolean).join(' · ');
        return {
          value: option.value,
          label: option.label,
          ...(hint && { hint }),
          ...(picture && { media: picture }),
        };
      })}
      onChange={(next) => {
        if (!field.options.find((option) => option.value === next)?.disabled) onChange(next);
      }}
    />
  );
}
