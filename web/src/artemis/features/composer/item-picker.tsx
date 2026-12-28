import { entityTarget, listEntities, useEntityTypes } from '@ismou-workspace/app-react';
import type { PickedEntity } from '@ismou-workspace/artemis-contracts/client';
import type { Entity } from '@ismou-workspace/contracts';
import { useLocale } from '@ismou-workspace/translations/react';
import { Button, Dialog, Field, List, Notice, PickCircle, Row, Spinner } from '@ismou-workspace/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useDebounce } from 'use-debounce';
import { z } from 'zod';
import { entityRow } from '../../../shared/search/entity-row';
import { useArtemisMessages } from '../../translations';
import type { AttachableType } from './attach-menu';

const DataSchema = z.unknown();

export interface ItemPickerProps {
  type: AttachableType;
  /** How many more may be attached. */
  max: number;
  onClose: () => void;
  onPick: (entities: PickedEntity[]) => void;
}

/** Things of one type, from the apps that hold them, to attach. */
export function ItemPicker({ type, max, onClose, onPick }: ItemPickerProps) {
  const t = useArtemisMessages();
  const locale = useLocale();
  const definitions = useEntityTypes();
  const [search, setSearch] = useState('');
  const [query] = useDebounce(search.trim(), 200);
  const [picked, setPicked] = useState<ReadonlyMap<string, PickedEntity>>(new Map());
  const list = useQuery({
    queryKey: ['entities', 'attach', type.id, query] as const,
    queryFn: ({ signal }) =>
      listEntities(type.id, DataSchema, query ? { params: { search: query } } : {}, signal),
    placeholderData: keepPreviousData,
  });
  const definition = definitions?.get(type.id);
  const silent = list.data?.providers.find((provider) => !provider.available);
  const down = list.isError ? type.appName : silent?.name;
  const entities = list.data?.entities ?? [];
  const full = picked.size >= max;

  const rowOf = (entity: Entity) => {
    const provider = list.data?.providers.find(({ id }) => id === entity.providerId);
    if (!definition || !provider) return null;
    const key = `${entity.providerId}:${entity.id}`;
    const { title, detail, media } = entityRow(definition, entity, locale, provider);
    const toggle = () => {
      const next = new Map(picked);
      if (!next.delete(key)) {
        if (full) return;
        next.set(key, {
          ...entityTarget(entity),
          title,
          provider: { id: provider.id, name: provider.name },
        });
      }
      setPicked(next);
    };
    return (
      <Row
        key={key}
        media={media}
        title={title}
        detail={detail}
        onOpen={toggle}
        end={<PickCircle checked={picked.has(key)} label={title} onClick={toggle} />}
      />
    );
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={type.plural}
      actions={
        <>
          <Button onClick={onClose}>{t.cancel}</Button>
          <Button
            variant="ink"
            disabled={picked.size === 0}
            onClick={() => {
              onPick([...picked.values()]);
              onClose();
            }}
          >
            {picked.size > 1 ? t.addN(picked.size) : t.add}
          </Button>
        </>
      }
    >
      <Field
        label={t.pickSearch}
        search
        type="search"
        value={search}
        autoComplete="off"
        onChange={(event) => setSearch(event.target.value)}
        onClear={() => setSearch('')}
      />
      {down && (
        <Notice
          tone="warning"
          small
          title={`${t.appDown(down)} · ${t.appDownText}`}
          action={{ label: t.retry, onAct: () => void list.refetch() }}
        />
      )}
      {full && <p className="text-grey text-small">{t.pickMax}</p>}
      {list.isPending || !definitions ? (
        <Spinner className="mx-auto my-6" />
      ) : entities.length === 0 ? (
        !down && <p className="py-6 text-center text-grey">{query ? t.noResults : t.nothing}</p>
      ) : (
        <div className="max-h-80 overflow-y-auto">
          <List>{entities.map(rowOf)}</List>
        </div>
      )}
    </Dialog>
  );
}
