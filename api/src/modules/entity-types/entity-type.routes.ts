import {
  AppIdSchema,
  CORE_API_PATHS,
  type EntityHandlerList,
  type EntityKindList,
  type EntityProviderList,
  EntityTypeIdSchema,
  type EntityTypeList,
  LocaleSchema,
} from '@ismou-workspace/contracts';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import { z } from 'zod';
import { ARTEMIS_APP_ID, actsAsArtemis } from '../artemis/platform';
import type { EntityService } from '../entities/entity.service';
import type { RequireAccount } from '../sessions/require-account.middleware';
import type { EntityTypeService } from './entity-type.service';

export interface EntityTypeRoutesOptions {
  entityTypeService: EntityTypeService;
  entityService: Pick<EntityService, 'providers'>;
  requireAccount: RequireAccount;
  /** What the core's own pages may do with entities, acting as Artemis. */
  artemisScope: () => readonly string[];
}

const TypeParamSchema = z.object({ type: EntityTypeIdSchema });

const TemplateParamSchema = TypeParamSchema.extend({
  appId: AppIdSchema,
  kind: z.string().min(1).max(40),
});

const TemplateQuerySchema = z.object({ locale: LocaleSchema.optional() });

/** A template is a file to store, never a page to run on the core's origin. */
const TEMPLATE_SANDBOX_POLICY = "default-src 'none'; sandbox";

/** Templates change with the app's releases: a short while in the browser's cache is enough. */
const TEMPLATE_CACHE_CONTROL = 'private, max-age=300';

/**
 * The merged entity types, the apps handling their actions, the kinds apps support and their
 * templates, for any signed-in account: apps' servers relay them to web clients.
 */
export function createEntityTypeRoutes({
  entityTypeService,
  entityService,
  requireAccount,
  artemisScope,
}: EntityTypeRoutesOptions) {
  return new Hono()
    .get(CORE_API_PATHS.entityTypes, requireAccount(), (context) => {
      context.header('Cache-Control', 'no-store');
      return context.json({ types: entityTypeService.list() } satisfies EntityTypeList);
    })
    .get(CORE_API_PATHS.entityProviders, requireAccount(), (context) => {
      const { appId, permissions } = context.get('caller');
      context.header('Cache-Control', 'no-store');
      const providers = entityService.providers({
        accountId: context.get('current').account.id,
        ...(appId !== null && !actsAsArtemis(appId, permissions)
          ? { appId, scope: permissions }
          : { appId: ARTEMIS_APP_ID, scope: artemisScope() }),
      });
      return context.json({ providers } satisfies EntityProviderList);
    })
    .get(
      CORE_API_PATHS.entityHandlers,
      requireAccount(),
      validate('param', TypeParamSchema),
      (context) => {
        context.header('Cache-Control', 'no-store');
        const handlers = entityTypeService.handlers(context.req.valid('param').type);
        return context.json({ handlers } satisfies EntityHandlerList);
      },
    )
    .get(
      CORE_API_PATHS.entityKinds,
      requireAccount(),
      validate('param', TypeParamSchema),
      (context) => {
        context.header('Cache-Control', 'no-store');
        const kinds = entityTypeService.kinds(context.req.valid('param').type);
        return context.json({ kinds } satisfies EntityKindList);
      },
    )
    .get(
      CORE_API_PATHS.entityKindTemplate,
      requireAccount(),
      validate('param', TemplateParamSchema),
      validate('query', TemplateQuerySchema),
      async (context) => {
        const { type, appId, kind } = context.req.valid('param');
        const { bytes, contentType, filename } = await entityTypeService.template(
          type,
          appId,
          kind,
          context.req.valid('query').locale,
        );
        return new Response(bytes, {
          headers: {
            'content-type': contentType ?? 'application/octet-stream',
            'content-length': String(bytes.byteLength),
            'content-disposition': `attachment; filename="${filename}"`,
            'content-security-policy': TEMPLATE_SANDBOX_POLICY,
            'x-content-type-options': 'nosniff',
            'cache-control': TEMPLATE_CACHE_CONTROL,
          },
        });
      },
    );
}
