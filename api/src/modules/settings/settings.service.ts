import type { SettingsCall, SettingsHandler, SettingsListQuery } from '@ismou-workspace/app-server';
import {
  hasPermissions,
  type Locale,
  SETTINGS_VOCABULARY,
  type SettingsActionCall,
  type SettingsAppList,
  type SettingsPatch,
  type SettingsScope,
} from '@ismou-workspace/contracts';
import type { AccountWithPermissions } from '@ismou-workspace/core-contracts';
import { FieldError } from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import type { AccountService } from '../accounts/account.service';
import type { AppService } from '../apps/app.service';
import type { AppConsentRepository } from '../consents/app-consent.repository';
import type { AppFields, Asker } from './app-fields';
import type { Asking } from './pages/settings-kit';
import type { SettingsGateway } from './settings.gateway';

const REFUSED: Record<Locale, string> = {
  en: "This can't be picked.",
  fr: 'Ce choix est impossible.',
};

type SettingsAppEntry = SettingsAppList['apps'][number];

/** Settings the core answers itself, in process: its own, and Artemis's. */
export interface BuiltInSettings
  extends Pick<SettingsAppEntry, 'id' | 'name' | 'iconUrl' | 'tint' | 'place'> {
  scopes: readonly SettingsScope[];
  /** For who asks: a built-in checks its own pages' rights with them. */
  handler(asking: Asking): SettingsHandler;
  /** Shown after the enrolled apps rather than before. */
  last?: true;
  /** What it takes to administer it at all; each of its pages may ask more. */
  administration?: 'admin:apps:write';
}

export interface SettingsServiceOptions {
  builtIns: readonly BuiltInSettings[];
  gateway: SettingsGateway;
  appFields: AppFields;
  appService: Pick<AppService, 'list' | 'find'>;
  consents: Pick<AppConsentRepository, 'exists'>;
  accountService: Pick<AccountService, 'findPreferences' | 'verifyPassword'>;
}

export interface SettingsRequest extends Asking {
  appId: string;
  scope: SettingsScope;
  /** What the page is about (`?of=`). */
  of?: string | undefined;
}

export interface SettingsActionRequest extends SettingsRequest {
  action: string;
  call: SettingsActionCall;
  password?: string | undefined;
  files: Record<string, File>;
}

/**
 * Who may ask for which settings, and who answers: the core itself, Artemis or an enrolled app.
 * What is sent and answered passes through: nothing of it is kept.
 */
export function createSettingsService({
  builtIns,
  gateway,
  appFields,
  appService,
  consents,
  accountService,
}: SettingsServiceOptions) {
  const localeOf = ({ account }: AccountWithPermissions) =>
    accountService.findPreferences(account.id)?.locale ?? 'en';

  const administersApps = ({ permissions }: AccountWithPermissions) =>
    hasPermissions(permissions, ['admin:apps:write']);

  const forbidden = () => new HTTPException(403, { message: 'These settings are not yours.' });

  /** The handler of the settings asked for, once the account may ask for them. */
  function handlerOf({
    current,
    sessionToken,
    appId,
    scope,
  }: Asking & Pick<SettingsRequest, 'appId' | 'scope'>): SettingsHandler {
    const builtIn = builtIns.find(({ id }) => id === appId);
    if (builtIn) {
      if (!builtIn.scopes.includes(scope)) throw new HTTPException(404, { message: 'Not found.' });
      if (scope === 'administration' && builtIn.administration && !administersApps(current)) {
        throw forbidden();
      }
      return builtIn.handler({ current, sessionToken });
    }
    const registered = appService.find(appId);
    if (!registered?.manifest.settings?.scopes.includes(scope)) {
      throw new HTTPException(404, { message: 'Not found.' });
    }
    const allowed =
      scope === 'account' ? consents.exists(current.account.id, appId) : administersApps(current);
    if (!allowed) throw forbidden();
    return gateway.handlerFor(registered.app, administersApps(current));
  }

  function prepare(request: SettingsRequest) {
    const handler = handlerOf(request);
    const { current, appId, of } = request;
    const call: SettingsCall = {
      accountId: current.account.id,
      locale: localeOf(current),
      of,
      vocabulary: SETTINGS_VOCABULARY,
    };
    const asker: Asker = { accountId: call.accountId, locale: call.locale, appId };
    return { handler, call, asker };
  }

  /** Refuses a change naming an app its field wouldn't list. */
  async function checkAppValues(
    { handler, call, asker }: ReturnType<typeof prepare>,
    scope: SettingsScope,
    page: string,
    { values }: SettingsPatch,
  ) {
    const fields = appFields.of(await handler.page(scope, page, call));
    const errors: Record<string, string> = {};
    for (const [id, value] of Object.entries(values)) {
      // Fields of the same id, on several items of a list, list the same apps.
      const field = fields.find((candidate) => candidate.id === id);
      if (field && value !== null && !appFields.lists(field, asker, value)) {
        errors[id] = REFUSED[call.locale];
      }
    }
    if (Object.keys(errors).length > 0) throw new FieldError(errors);
  }

  return {
    /** Every app with settings this account may see, asked all at once. */
    async index({ current, sessionToken }: Asking, locale?: Locale): Promise<SettingsAppList> {
      const accountId = current.account.id;
      const language = locale ?? localeOf(current);
      const call: SettingsCall = {
        accountId,
        locale: language,
        of: undefined,
        vocabulary: SETTINGS_VOCABULARY,
      };

      async function scopeOf(appId: string, scope: SettingsScope) {
        try {
          const handler = handlerOf({ current, sessionToken, appId, scope });
          const overview = await handler.overview(scope, call);
          return { state: 'ready' as const, overview };
        } catch (error) {
          if (error instanceof HTTPException && error.status === 403) return undefined;
          return { state: 'unreachable' as const };
        }
      }

      async function entryOf(
        app: Pick<SettingsAppEntry, 'id' | 'name' | 'iconUrl' | 'tint' | 'place'>,
        scopes: readonly SettingsScope[],
      ): Promise<SettingsAppEntry | undefined> {
        const answers = await Promise.all(
          scopes.map(async (scope) => {
            // Never opened: the app is told nothing of this account.
            if (scope === 'account' && appService.find(app.id)) {
              if (!consents.exists(accountId, app.id)) {
                return [scope, { state: 'not-allowed' as const }] as const;
              }
            }
            return [scope, await scopeOf(app.id, scope)] as const;
          }),
        );
        const seen = answers.filter(([, answer]) => answer !== undefined);
        if (!seen.length) return undefined;
        const { id, name, iconUrl, tint, place } = app;
        return { id, name, iconUrl, tint, place, scopes: Object.fromEntries(seen) };
      }

      const apps = appService.list().flatMap((app) => {
        const settings = appService.find(app.id)?.manifest.settings;
        if (!settings) return [];
        const entry = {
          id: app.id,
          name: app.name,
          iconUrl: app.iconUrl,
          tint: app.tint,
          place: settings.place,
        };
        return [entryOf(entry, settings.scopes)];
      });
      const builtIn = (last: boolean) =>
        builtIns
          .filter((each) => Boolean(each.last) === last)
          .map((each) => entryOf(each, each.scopes));
      const entries = await Promise.all([...builtIn(false), ...apps, ...builtIn(true)]);
      return { apps: entries.filter((entry) => entry !== undefined) };
    },

    async overview(request: SettingsRequest) {
      const { handler, call } = prepare(request);
      return handler.overview(request.scope, call);
    },

    async page(request: SettingsRequest, page: string) {
      const { handler, call, asker } = prepare(request);
      return appFields.fill(await handler.page(request.scope, page, call), asker);
    },

    async save(request: SettingsRequest, page: string, patch: SettingsPatch) {
      const prepared = prepare(request);
      await checkAppValues(prepared, request.scope, page, patch);
      const { handler, call, asker } = prepared;
      return appFields.fill(await handler.save(request.scope, page, call, patch), asker);
    },

    async list(request: SettingsRequest, page: string, list: string, query: SettingsListQuery) {
      const { handler, call, asker } = prepare(request);
      return appFields.fill(await handler.list(request.scope, page, list, call, query), asker);
    },

    async reorder(request: SettingsRequest, page: string, list: string, items: string[]) {
      const { handler, call, asker } = prepare(request);
      return appFields.fill(await handler.reorder(request.scope, page, list, call, items), asker);
    },

    async options(
      request: SettingsRequest,
      page: string,
      field: string,
      query: string,
      form: string | undefined,
    ) {
      const { handler, call } = prepare(request);
      return { options: await handler.options(request.scope, page, field, call, query, form) };
    },

    /**
     * Runs an action. The core checks the password given and keeps it: whoever runs the action
     * is told only that it was checked, and refuses one that needs it without.
     */
    async act(request: SettingsActionRequest) {
      const { handler, call, asker } = prepare(request);
      const { password, scope, action } = request;
      if (password !== undefined) {
        await accountService.verifyPassword(call.accountId, password);
      }
      const answer = await handler.act(
        scope,
        action,
        call,
        request.call,
        request.files,
        password !== undefined,
      );
      return answer instanceof Response ? answer : appFields.fill(answer, asker);
    },
  };
}

export type SettingsService = ReturnType<typeof createSettingsService>;
