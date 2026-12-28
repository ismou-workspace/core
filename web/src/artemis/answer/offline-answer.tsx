import type { AsleepReason } from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { CORE_PAGE_PATHS } from '@ismou-workspace/core-contracts';
import { useLocale } from '@ismou-workspace/translations/react';
import { buttonStyles, List, Row } from '@ismou-workspace/ui';
import { entityRow } from '../../shared/search/entity-row';
import { useEverythingSearch } from '../../shared/search/use-everything-search';
import { useHasPermission } from '../../shared/session/use-current-account';
import { useAnswerMessages } from './translations';

const SHOWN = 4;

const FIX_PATH = fillPath(CORE_PAGE_PATHS.adminService, { appId: 'artemis' });

export interface OfflineAnswerProps {
  reason: AsleepReason;
  query: string;
  onNavigate?: ((url: string) => void) | undefined;
}

/** Asleep, she can't answer, but she can still search: nothing is stored. */
export function OfflineAnswer({ reason, query, onNavigate }: OfflineAnswerProps) {
  const t = useAnswerMessages().offline;
  const locale = useLocale();
  const administrator = useHasPermission('admin:apps:write');
  const { search } = useEverythingSearch(query, undefined);
  const found = search.results
    .flatMap(({ type, provider, entities }) => {
      const definition = search.types.find(({ id }) => id === type);
      return definition
        ? entities.map((entity) => ({
            id: `${provider.id}:${entity.id}`,
            url: entity.url,
            ...entityRow(definition, entity, locale, provider),
          }))
        : [];
    })
    .slice(0, SHOWN);
  return (
    <div className="grid min-w-0 gap-3">
      <p>{t[reason]}</p>
      {found.length > 0 && (
        <List>
          {found.map(({ id, title, detail, media, url }) => (
            <Row
              key={id}
              media={media}
              title={title}
              detail={detail}
              {...(url && {
                onOpen: () => (onNavigate ?? ((to) => window.location.assign(to)))(url),
              })}
            />
          ))}
        </List>
      )}
      {administrator && (
        <a href={FIX_PATH} className={buttonStyles({ variant: 'mist' })}>
          {t.fix}
        </a>
      )}
    </div>
  );
}
