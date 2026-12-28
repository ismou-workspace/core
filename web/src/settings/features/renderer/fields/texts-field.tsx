import { useSharedMessages } from '@ismou-workspace/translations/react';
import { Button, Field, IconButton } from '@ismou-workspace/ui';
import { XIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { useMessages } from '../../../../translations';
import { type FieldProps, helpOf } from './field-types';

export function TextsField({ field, value, onChange, disabled, error }: FieldProps<'texts'>) {
  const t = useMessages().renderer;
  const shared = useSharedMessages().common;
  const [draft, setDraft] = useState('');
  const texts = Array.isArray(value) ? (value as string[]) : [];
  const full = field.max !== undefined && texts.length >= field.max;
  const add = () => {
    const text = draft.trim();
    if (text && !texts.includes(text) && !full) onChange([...texts, text]);
    setDraft('');
  };
  return (
    <div className="grid gap-2">
      <Field
        label={field.label}
        help={helpOf(field)}
        error={error}
        disabled={disabled || full}
        placeholder={field.placeholder}
        type={field.format === 'email' ? 'email' : 'text'}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          add();
        }}
        end={
          draft.trim() ? (
            <Button size="small" onClick={add}>
              {t.add}
            </Button>
          ) : undefined
        }
      />
      {texts.length > 0 && (
        <ul aria-label={field.label} className="grid gap-1">
          {texts.map((text) => (
            <li key={text} className="flex min-h-11 items-center gap-2">
              <span className="wrap-anywhere min-w-0 flex-1">{text}</span>
              <IconButton
                icon={XIcon}
                weight="bold"
                label={`${shared.remove} ${text}`}
                disabled={disabled}
                onClick={() => onChange(texts.filter((other) => other !== text))}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
