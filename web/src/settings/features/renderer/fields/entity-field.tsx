import { EntityPickerDialog, readEntity, useEntityTypes } from '@ismou-workspace/app-react';
import { type EntityRef, entityTitleOf } from '@ismou-workspace/contracts';
import { useLocale, useSharedMessages } from '@ismou-workspace/translations/react';
import { Button, IconButton } from '@ismou-workspace/ui';
import { XIcon } from '@phosphor-icons/react';
import { useQueries } from '@tanstack/react-query';
import { useState } from 'react';
import { z } from 'zod';
import { useMessages } from '../../../../translations';
import { type FieldProps, helpOf } from './field-types';

const keyOf = ({ providerId, ownerId, id }: EntityRef) => `${providerId}/${ownerId}/${id}`;

export function EntityField({ field, value, onChange, disabled, error }: FieldProps<'entity'>) {
  const t = useMessages().renderer;
  const shared = useSharedMessages().common;
  const locale = useLocale();
  const types = useEntityTypes();
  const [picking, setPicking] = useState(false);
  const [titles, setTitles] = useState<Record<string, string>>({});
  const refs = Array.isArray(value) ? (value as EntityRef[]) : [];
  const held = useQueries({
    queries: refs.map((ref) => ({
      queryKey: ['entities', 'settings', keyOf(ref), locale],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        readEntity({ ...ref, via: null }, z.unknown(), signal),
      enabled: !titles[keyOf(ref)],
    })),
  });
  const definition = types?.get(field.type);
  const titleOf = (ref: EntityRef, index: number) => {
    const entity = held[index]?.data?.entity;
    return (
      titles[keyOf(ref)] ??
      (entity && definition && entityTitleOf(definition, entity.data)) ??
      ref.id
    );
  };
  const note = error ?? helpOf(field);
  return (
    <div className="grid gap-2">
      <span>{field.label}</span>
      {note && <p className="text-grey text-small">{note}</p>}
      {refs.map((ref, index) => (
        <div key={keyOf(ref)} className="flex min-h-11 items-center gap-2">
          <span className="min-w-0 flex-1 truncate">{titleOf(ref, index)}</span>
          <IconButton
            icon={XIcon}
            weight="bold"
            label={`${shared.remove} ${titleOf(ref, index)}`}
            disabled={disabled}
            onClick={() => onChange(refs.filter((other) => keyOf(other) !== keyOf(ref)))}
          />
        </div>
      ))}
      <Button className="justify-self-start" disabled={disabled} onClick={() => setPicking(true)}>
        {t.choose}
      </Button>
      <EntityPickerDialog
        open={picking}
        onClose={() => setPicking(false)}
        title={field.label}
        types={[field.type]}
        {...(field.multiple && { multiple: true })}
        onPick={(picked) => {
          const next = picked.map(({ type, providerId, ownerId, id }) => ({
            type,
            providerId,
            ownerId,
            id,
          }));
          setTitles((all) => ({
            ...all,
            ...Object.fromEntries(next.map((ref, i) => [keyOf(ref), picked[i]?.title ?? ref.id])),
          }));
          const kept = field.multiple
            ? refs.filter((ref) => !next.some((other) => keyOf(other) === keyOf(ref)))
            : [];
          onChange([...kept, ...next]);
        }}
      />
    </div>
  );
}
