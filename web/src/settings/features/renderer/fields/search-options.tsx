import type { SettingsOption } from '@ismou-workspace/contracts';
import { Check, Field, Radio } from '@ismou-workspace/ui';
import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useDebounce } from 'use-debounce';
import { useMessages } from '../../../../translations';
import { useRenderer } from '../renderer-context';

/** Too many options to send: the app answers them as the person types. */
export function SearchOptions({
  field,
  form,
  label,
  picked,
  held,
  multiple,
  disabled,
  help,
  error,
  onPick,
}: {
  field: string;
  form: string | undefined;
  label: string;
  picked: string[];
  /** The picked options, as the page sent them. */
  held: SettingsOption[];
  multiple: boolean;
  disabled: boolean;
  help: string | undefined;
  error: string | undefined;
  onPick: (values: string[]) => void;
}) {
  const t = useMessages().renderer;
  const { search, target, page, of } = useRenderer();
  const [text, setText] = useState('');
  const [query] = useDebounce(text.trim(), 200);
  const [seen, setSeen] = useState<SettingsOption[]>(held);
  const name = useId();
  const found = useQuery({
    queryKey: ['settings', 'options', target, page, of, field, form, query],
    queryFn: () => search(field, query, form),
    enabled: query !== '',
  });
  const shown = query ? (found.data ?? []) : seen.filter(({ value }) => picked.includes(value));
  const Choice = multiple ? Check : Radio;
  return (
    <fieldset className="grid gap-1">
      <Field
        label={label}
        search
        value={text}
        disabled={disabled}
        help={help}
        error={error}
        onChange={(event) => setText(event.target.value)}
        onClear={() => setText('')}
      />
      {query && found.data?.length === 0 && <p className="text-grey">{t.noResults}</p>}
      {shown.map((option) => (
        <Choice
          key={option.value}
          name={name}
          disabled={disabled || option.disabled !== undefined}
          checked={picked.includes(option.value)}
          onChange={(event) => {
            setSeen((all) => [...all.filter(({ value }) => value !== option.value), option]);
            if (!multiple) return onPick([option.value]);
            onPick(
              event.target.checked
                ? [...picked, option.value]
                : picked.filter((value) => value !== option.value),
            );
          }}
        >
          {option.label}
          {(option.disabled ?? option.hint) && (
            <small className="block text-grey text-small">{option.disabled ?? option.hint}</small>
          )}
        </Choice>
      ))}
    </fieldset>
  );
}
