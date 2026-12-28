import { Check } from '@ismou-workspace/ui';
import { type FieldProps, helpOf } from './field-types';
import { SearchOptions } from './search-options';

export function ChoicesField({
  field,
  value,
  onChange,
  disabled,
  error,
  form,
}: FieldProps<'choices'>) {
  const picked = Array.isArray(value) ? (value as string[]) : [];
  if (field.search) {
    return (
      <SearchOptions
        field={field.id}
        form={form}
        label={field.label}
        picked={picked}
        held={field.options}
        multiple
        disabled={disabled}
        help={helpOf(field)}
        error={error}
        onPick={onChange}
      />
    );
  }
  const note = error ?? helpOf(field);
  return (
    <fieldset>
      <legend className="pt-2">{field.label}</legend>
      {note && <p className="text-grey text-small">{note}</p>}
      {field.options.map((option) => (
        <Check
          key={option.value}
          checked={picked.includes(option.value)}
          disabled={disabled || option.disabled !== undefined}
          onChange={(event) =>
            onChange(
              event.target.checked
                ? [...picked, option.value]
                : picked.filter((one) => one !== option.value),
            )
          }
        >
          {option.label}
          {(option.disabled ?? option.hint) && (
            <small className="block text-grey text-small">{option.disabled ?? option.hint}</small>
          )}
        </Check>
      ))}
    </fieldset>
  );
}
