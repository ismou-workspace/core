import {
  CORE_SETTINGS_PATHS,
  isLocale,
  MAX_ENTITY_BODY_BYTES,
  SETTINGS_CALL_PART,
  SETTINGS_PARAMS,
  SettingsBrowserActionCallSchema,
  SettingsNameSchema,
  SettingsOrderSchema,
  SettingsPatchSchema,
  SettingsScopeSchema,
  settingsFilePart,
} from '@ismou-workspace/contracts';
import { limitUploadSize, validate } from '@ismou-workspace/server-kit';
import { type Context, Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import { HTTPException } from 'hono/http-exception';
import type {
  RequirePermissions,
  RequirePermissionsEnv,
} from '../sessions/require-permissions.middleware';
import type { SettingsRequest, SettingsService } from './settings.service';

export interface SettingsRoutesOptions {
  settings: SettingsService;
  requirePermissions: RequirePermissions;
}

interface SettingsEnv {
  Variables: RequirePermissionsEnv['Variables'] & { settings: SettingsRequest };
}

const badCall = () => new HTTPException(400, { message: 'Expected an action call.' });
const notFound = () => new HTTPException(404, { message: 'Not found.' });

/** A page, list, field or action of the path or query: a name, or nothing is there. */
function named(value: string | undefined): string {
  const name = SettingsNameSchema.safeParse(value);
  if (!name.success) throw notFound();
  return name.data;
}

/** An action's call: JSON, or with files a form holding it beside one part per file. */
async function actionCallOf(context: Context) {
  const files: Record<string, File> = {};
  let sent: unknown;
  if (context.req.header('content-type')?.startsWith('multipart/form-data')) {
    const form = await context.req.formData().catch(() => undefined);
    const part = form?.get(SETTINGS_CALL_PART);
    const text = typeof part === 'string' ? part : await part?.text();
    try {
      sent = JSON.parse(text ?? '');
    } catch {
      throw badCall();
    }
    const prefix = settingsFilePart('');
    for (const [name, value] of form ?? []) {
      if (name.startsWith(prefix) && typeof value !== 'string') {
        files[name.slice(prefix.length)] = value;
      }
    }
  } else {
    sent = await context.req.json().catch(() => undefined);
  }
  const parsed = SettingsBrowserActionCallSchema.safeParse(sent);
  if (!parsed.success) throw badCall();
  const { password, ...call } = parsed.data;
  return { call, password, files };
}

/**
 * The settings of every app, for the core's Settings page: the browser session only, and the
 * same paths as an app's own, under `/api/settings/:appId`.
 */
export function createSettingsRoutes({ settings, requirePermissions }: SettingsRoutesOptions) {
  /** Settings are never cached: they may hold what an account keeps to itself. */
  const noStore = createMiddleware(async (context, next) => {
    context.header('Cache-Control', 'no-store');
    await next();
  });

  const target = createMiddleware<SettingsEnv>(async (context, next) => {
    const scope = SettingsScopeSchema.safeParse(context.req.param('scope'));
    if (!scope.success) throw notFound();
    context.set('settings', {
      current: context.get('current'),
      sessionToken: context.get('sessionToken'),
      appId: context.req.param('appId') ?? '',
      scope: scope.data,
      of: context.req.query(SETTINGS_PARAMS.of) || undefined,
    });
    await next();
  });

  const signedIn = requirePermissions();
  const limit = limitUploadSize(MAX_ENTITY_BODY_BYTES, 'The request is too large.');
  const param = (context: Context, name: string) => named(context.req.param(name));

  return new Hono<SettingsEnv>()
    .get(CORE_SETTINGS_PATHS.index, noStore, signedIn, async (context) => {
      const locale = context.req.query(SETTINGS_PARAMS.locale);
      return context.json(
        await settings.index(
          { current: context.get('current'), sessionToken: context.get('sessionToken') },
          locale && isLocale(locale) ? locale : undefined,
        ),
      );
    })
    .get(CORE_SETTINGS_PATHS.overview, noStore, signedIn, target, async (context) =>
      context.json(await settings.overview(context.get('settings'))),
    )
    .get(CORE_SETTINGS_PATHS.page, noStore, signedIn, target, async (context) =>
      context.json(await settings.page(context.get('settings'), param(context, 'page'))),
    )
    .patch(
      CORE_SETTINGS_PATHS.page,
      noStore,
      signedIn,
      target,
      limit,
      validate('json', SettingsPatchSchema),
      async (context) =>
        context.json(
          await settings.save(
            context.get('settings'),
            param(context, 'page'),
            context.req.valid('json'),
          ),
        ),
    )
    .get(CORE_SETTINGS_PATHS.list, noStore, signedIn, target, async (context) =>
      context.json(
        await settings.list(
          context.get('settings'),
          param(context, 'page'),
          param(context, 'list'),
          {
            query: context.req.query(SETTINGS_PARAMS.query),
            filter: context.req.query(SETTINGS_PARAMS.filter),
            cursor: context.req.query(SETTINGS_PARAMS.cursor),
          },
        ),
      ),
    )
    .put(
      CORE_SETTINGS_PATHS.listOrder,
      noStore,
      signedIn,
      target,
      limit,
      validate('json', SettingsOrderSchema),
      async (context) =>
        context.json(
          await settings.reorder(
            context.get('settings'),
            param(context, 'page'),
            param(context, 'list'),
            context.req.valid('json').items,
          ),
        ),
    )
    .get(CORE_SETTINGS_PATHS.options, noStore, signedIn, target, async (context) =>
      context.json(
        await settings.options(
          context.get('settings'),
          param(context, 'page'),
          param(context, 'field'),
          context.req.query(SETTINGS_PARAMS.query) ?? '',
          context.req.query(SETTINGS_PARAMS.form),
        ),
      ),
    )
    .post(CORE_SETTINGS_PATHS.action, noStore, signedIn, target, limit, async (context) => {
      const { call, password, files } = await actionCallOf(context);
      const answer = await settings.act({
        ...context.get('settings'),
        action: param(context, 'action'),
        call,
        password,
        files,
      });
      return answer instanceof Response ? answer : context.json(answer);
    });
}
