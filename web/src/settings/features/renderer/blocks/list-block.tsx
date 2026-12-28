import type { SettingsBlock, SettingsListPage } from '@ismou-workspace/contracts';
import {
  Button,
  Empty,
  Field,
  List,
  Reorder,
  Segments,
  Select,
  Surface,
} from '@ismou-workspace/ui';
import { type InfiniteData, useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useDebounce } from 'use-debounce';
import { useMessages } from '../../../../translations';
import { fetchSettingsList } from '../../../api/settings.api';
import { ActionButtons } from '../actions/actions';
import { useRenderer } from '../renderer-context';
import { useMedia } from '../use-media';
import { ListItem } from './list-item';

type ListBlockType = Extract<SettingsBlock, { block: 'list' }>;

const ALL = 'all';

/** The items: the page's first ones, or those a search or a filter finds, then more. */
function useItems(block: ListBlockType, query: string, filter: string) {
  const { target, page, of } = useRenderer();
  const asked = query !== '' || filter !== ALL;
  const held: InfiniteData<SettingsListPage, string | undefined> = {
    pages: [{ items: block.items, ...(block.cursor && { cursor: block.cursor }) }],
    pageParams: [undefined],
  };
  const found = useInfiniteQuery({
    // The page's own items are in the key: read again, they start the list afresh.
    queryKey: ['settings', 'list', target, page, of, block.id, query, filter, asked || block.items],
    queryFn: ({ pageParam, signal }) =>
      fetchSettingsList(
        target,
        page,
        block.id,
        of,
        {
          ...(query && { query }),
          ...(filter !== ALL && { filter }),
          ...(pageParam && { cursor: pageParam }),
        },
        signal,
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.cursor,
    enabled: asked,
    ...(!asked && { initialData: held, staleTime: Number.POSITIVE_INFINITY }),
  });
  return {
    items: found.data?.pages.flatMap((one) => one.items) ?? [],
    more: found.hasNextPage ? () => void found.fetchNextPage() : undefined,
    fetching: found.isFetching,
    asked,
  };
}

export function ListBlock({ block }: { block: ListBlockType }) {
  const t = useMessages().renderer;
  const { offline, reorder } = useRenderer();
  const [text, setText] = useState('');
  const [query] = useDebounce(text.trim(), 250);
  const [filter, setFilter] = useState(ALL);
  const { items, more, fetching, asked } = useItems(block, query, filter);
  const media = useMedia(items.map((item) => item.media));
  const filters = block.filters && [{ value: ALL, label: t.all }, ...block.filters];
  return (
    <div className="grid grid-cols-1 gap-2">
      {block.title && <h3 className="px-7 font-medium">{block.title}</h3>}
      {block.note && <p className="px-7 text-grey text-small">{block.note}</p>}
      {block.search && (
        <Field
          label={t.search}
          search
          value={text}
          onChange={(event) => setText(event.target.value)}
          onClear={() => setText('')}
        />
      )}
      {filters &&
        (filters.length <= 4 ? (
          <Segments label={t.filter} options={filters} value={filter} onChange={setFilter} />
        ) : (
          <Select
            shape="pill"
            label={t.filter}
            options={filters}
            value={filter}
            onChange={setFilter}
          />
        ))}
      {items.length === 0 && !fetching ? (
        asked ? (
          <p className="py-3 text-center text-grey">{t.noResults}</p>
        ) : (
          block.empty && <Empty title={block.empty.title}>{block.empty.text}</Empty>
        )
      ) : (
        items.length > 0 && (
          <Surface padding="rows">
            {block.reorder && !asked && !offline ? (
              <Reorder
                items={items.map((item) => ({ id: item.id, label: item.title, item }))}
                onReorder={(ids) => reorder(block.id, ids)}
                renderItem={({ item }) => (
                  <ListItem item={item} list={block.id} media={media(item.media)} handle />
                )}
              />
            ) : (
              <List aria-label={block.title}>
                {items.map((item) => (
                  <ListItem key={item.id} item={item} list={block.id} media={media(item.media)} />
                ))}
              </List>
            )}
          </Surface>
        )
      )}
      {more && (
        <Button className="justify-self-center" busy={fetching} onClick={more}>
          {t.showMore}
        </Button>
      )}
      {block.actions && <ActionButtons actions={block.actions} />}
    </div>
  );
}
