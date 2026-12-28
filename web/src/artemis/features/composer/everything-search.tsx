import { useLocale } from '@ismou-workspace/translations/react';
import { Dialog, Field, List, Row } from '@ismou-workspace/ui';
import { useState } from 'react';
import { entityRow } from '../../../shared/search/entity-row';
import { useEverythingSearch } from '../../../shared/search/use-everything-search';
import { useArtemisMessages } from '../../translations';

/** `Ctrl K` and `/` on her page, which has no bar: the bar's search, in a dialog. */
export function EverythingSearch({
  onClose,
  onNavigate,
}: {
  onClose: () => void;
  onNavigate: (url: string) => void;
}) {
  const t = useArtemisMessages();
  const locale = useLocale();
  const [query, setQuery] = useState('');
  const { search, settled } = useEverythingSearch(query.trim(), undefined);
  const found = search.results.flatMap(({ type, provider, entities }) => {
    const definition = search.types.find(({ id }) => id === type);
    return definition
      ? entities.map((entity) => ({
          id: `${provider.id}:${entity.id}`,
          url: entity.url,
          ...entityRow(definition, entity, locale, provider),
        }))
      : [];
  });
  return (
    <Dialog open onClose={onClose} title={t.searchEverything}>
      <Field
        label={t.pickSearch}
        search
        type="search"
        autoFocus
        autoComplete="off"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onClear={() => setQuery('')}
      />
      {found.length === 0 && query.trim() !== '' && settled && (
        <p className="py-6 text-center text-grey">{t.noResults}</p>
      )}
      <div className="max-h-80 overflow-y-auto">
        <List>
          {found.map(({ id, title, detail, media, url }) => (
            <Row
              key={id}
              media={media}
              title={title}
              detail={detail}
              {...(url && { onOpen: () => onNavigate(url) })}
            />
          ))}
        </List>
      </div>
    </Dialog>
  );
}
