import {
  type Locale,
  type SettingsField,
  type SettingsOption,
  typePermission,
} from '@ismou-workspace/contracts';
import type { AppService } from '../apps/app.service';
import type { AppConsentRepository } from '../consents/app-consent.repository';
import { mapPieces, piecesOf } from './settings-json';

/*
 * Fields of kind `app`: an app has no session to ask the core which apps the account may pick,
 * so the core lists them on the way out.
 */

export type AppField = Extract<SettingsField, { kind: 'app' }>;

const OWN_PROVIDER: Record<Locale, string> = { en: 'On your server', fr: 'Sur votre serveur' };

export interface AppChoicesOptions {
  appService: Pick<AppService, 'list' | 'find'>;
  consents: Pick<AppConsentRepository, 'exists' | 'findPermissions'>;
}

export interface Asker {
  accountId: string;
  locale: Locale;
  /** The app whose settings these are. */
  appId: string;
}

const isAppField = (piece: object): piece is AppField =>
  (piece as AppField).kind === 'app' && 'from' in piece;

export function createAppFields({ appService, consents }: AppChoicesOptions) {
  /** The apps the field lists, then its own options. */
  function choicesOf(field: AppField, { accountId, locale, appId }: Asker): SettingsOption[] {
    const { from } = field;
    if ('provides' in from) {
      const type = from.provides;
      const read = typePermission(type, 'read');
      const providers = appService.list().flatMap((app) => {
        if (!app.provides[type]) return [];
        if (app.id === appId) return [{ value: app.id, label: OWN_PROVIDER[locale] }];
        if (!(consents.findPermissions(accountId, app.id) as string[]).includes(read)) return [];
        return [{ value: app.id, label: app.providers[type]?.name ?? app.name }];
      });
      // The app's own comes first.
      const own = providers.filter(({ value }) => value === appId);
      return [...own, ...providers.filter(({ value }) => value !== appId), ...field.options];
    }
    const { type, action, kind } = from.handles;
    const handlers = appService
      .list()
      .filter(
        (app) => app.handles[type]?.[action]?.includes(kind) && consents.exists(accountId, app.id),
      )
      .map((app) => ({ value: app.id, label: app.name }));
    return [...handlers, ...field.options];
  }

  return {
    /**
     * The answer with every `app` field listing its choices, showing the first when its value is
     * none of them. A choice of provider with nothing to choose is left out.
     */
    fill<Answer>(answer: Answer, asker: Asker): Answer {
      return mapPieces(answer, (piece) => {
        if (!isAppField(piece)) return piece;
        const options = choicesOf(piece, asker);
        if ('provides' in piece.from && options.length <= 1) return undefined;
        const listed = options.some(({ value }) => value === piece.value);
        return { ...piece, options, value: listed ? piece.value : (options[0]?.value ?? null) };
      });
    },

    /** The `app` fields of an answer as the app gave it, by id. */
    of(answer: unknown): AppField[] {
      return piecesOf(answer).filter(isAppField) as unknown as AppField[];
    },

    lists(field: AppField, asker: Asker, value: unknown): boolean {
      return choicesOf(field, asker).some((choice) => choice.value === value);
    },
  };
}

export type AppFields = ReturnType<typeof createAppFields>;
