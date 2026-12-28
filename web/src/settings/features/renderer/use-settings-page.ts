import { useUndoable } from '@ismou-workspace/app-react';
import type {
  Locale,
  SettingsField,
  SettingsItemRef,
  SettingsPage,
  SettingsValue,
} from '@ismou-workspace/contracts';
import { CORE_SETTINGS_APP_ID } from '@ismou-workspace/core-contracts';
import { useLocale } from '@ismou-workspace/translations/react';
import { ApiError } from '@ismou-workspace/web-kit';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import { LAUNCHER_QUERY_KEY } from '../../../shared/launcher/use-launcher';
import { CURRENT_SESSION_QUERY_KEY } from '../../../shared/session/use-current-session';
import { useMessages } from '../../../translations';
import {
  fetchSettingsPage,
  reorderSettingsList,
  type SettingsTarget,
  saveSettings,
} from '../../api/settings.api';
import { SETTINGS_INDEX_QUERY_KEY } from '../../api/use-settings-apps';
import { fieldKey } from './values';

/** The fields a person types in: a refusal keeps what was written. */
const TYPED: ReadonlySet<string> = new Set(['text', 'secret', 'number', 'date', 'texts']);

export const settingsPageKey = (
  { appId, scope }: SettingsTarget,
  page: string,
  of: string | undefined,
  locale: Locale,
) => ['settings', 'page', appId, scope, page, of ?? null, locale] as const;

const without = <Value>(record: Record<string, Value>, key: string) => {
  const { [key]: _, ...rest } = record;
  return rest;
};

/**
 * One page: read, then changed one call after the other, never two at once; what the app answers
 * replaces what is on screen.
 */
export function useSettingsPage(target: SettingsTarget, page: string, of: string | undefined) {
  const t = useMessages().renderer;
  const locale = useLocale();
  const queryClient = useQueryClient();
  const { done } = useUndoable();
  const key = settingsPageKey(target, page, of, locale);
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => fetchSettingsPage(target, page, of, signal),
    retry: false,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    refetchInterval: ({ state }) =>
      state.data?.refreshAfter ? state.data.refreshAfter * 1000 : false,
  });

  const [overrides, setOverrides] = useState<Record<string, SettingsValue>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const latest = useRef(new Map<string, number>());

  /** Runs `call` after the ones already asked. */
  const enqueue = useCallback(<Result>(call: () => Promise<Result>): Promise<Result> => {
    const next = queue.current.then(call);
    queue.current = next.catch(() => {});
    return next;
  }, []);

  /** What may have changed with a setting: the overview, and for Ismou's own, the account. */
  const changed = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: SETTINGS_INDEX_QUERY_KEY });
    if (target.appId === CORE_SETTINGS_APP_ID) {
      void queryClient.invalidateQueries({ queryKey: CURRENT_SESSION_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: LAUNCHER_QUERY_KEY });
    }
  }, [queryClient, target.appId]);

  const reload = useCallback(
    () => queryClient.invalidateQueries({ queryKey: ['settings', 'page', target.appId] }),
    [queryClient, target.appId],
  );

  const change = useCallback(
    (field: SettingsField, value: SettingsValue, item?: SettingsItemRef) => {
      if (field.kind === 'unsupported') return;
      const id = fieldKey(field.id, item);
      const turn = (latest.current.get(id) ?? 0) + 1;
      latest.current.set(id, turn);
      const isLast = () => latest.current.get(id) === turn;
      const settle = () => {
        if (isLast()) setOverrides((all) => without(all, id));
      };
      setOverrides((all) => ({ ...all, [id]: value }));
      setErrors((all) => without(all, id));
      void enqueue(async () => {
        const revision = queryClient.getQueryData<SettingsPage>(key)?.revision;
        try {
          const answer = await saveSettings(target, page, of, {
            ...(item && { in: item }),
            values: { [field.id]: value },
            ...(revision !== undefined && { revision }),
          });
          queryClient.setQueryData(key, answer);
          settle();
          if (TYPED.has(field.kind)) done({ message: t.saved });
          changed();
        } catch (error) {
          const refused = error instanceof ApiError ? error : undefined;
          if (refused?.status === 422) {
            if (!isLast()) return;
            setErrors((all) => ({ ...all, [id]: refused.fields[field.id] ?? refused.message }));
            if (!TYPED.has(field.kind)) settle();
            return;
          }
          settle();
          if (refused?.status === 409 && revision !== undefined) {
            await reload();
            done({ message: t.changedElsewhere });
            return;
          }
          if (refused?.status === 404) await reload();
          done({ message: refused?.message ?? t.failed });
        }
      });
    },
    [enqueue, queryClient, key, target, page, of, done, t, changed, reload],
  );

  const reorder = useCallback(
    (list: string, items: string[]) => {
      void enqueue(async () => {
        try {
          queryClient.setQueryData(key, await reorderSettingsList(target, page, list, of, items));
        } catch (error) {
          done({ message: error instanceof ApiError ? error.message : t.failed });
          await reload();
        }
      });
    },
    [enqueue, queryClient, key, target, page, of, done, t, reload],
  );

  return { query, overrides, errors, change, reorder, enqueue, changed, reload };
}
