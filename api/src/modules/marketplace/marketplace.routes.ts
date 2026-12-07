import {
  type AddressingProbe,
  type AppAddressing,
  AppAddressingInputSchema,
  type AppRepository,
  AppRepositoryInputSchema,
  type AppRepositoryList,
  type AppUpdatePolicy,
  AppUpdatePolicySchema,
  type Installation,
  type InstallationList,
  InstallationRequestSchema,
  MARKETPLACE_API_PATHS,
  UninstallQuerySchema,
} from '@ismou-workspace/contracts';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import type { RequirePermissions } from '../sessions/require-permissions.middleware';
import type { MarketplaceService } from './marketplace.service';

export interface MarketplaceRoutesOptions {
  marketplaceService: MarketplaceService;
  requirePermissions: RequirePermissions;
}

/** The marketplace, for administrators of apps (`admin:apps:*`). */
export function createMarketplaceRoutes({
  marketplaceService,
  requirePermissions,
}: MarketplaceRoutesOptions) {
  const read = requirePermissions('admin:apps:read');
  const write = requirePermissions('admin:apps:write');

  return new Hono()
    .get(MARKETPLACE_API_PATHS.addressingProbe, (context) => {
      context.header('Cache-Control', 'no-store');
      return context.json({ probe: marketplaceService.probe() } satisfies AddressingProbe);
    })
    .get(MARKETPLACE_API_PATHS.addressing, read, (context) =>
      context.json(marketplaceService.addressing() satisfies AppAddressing),
    )
    .put(
      MARKETPLACE_API_PATHS.addressing,
      write,
      validate('json', AppAddressingInputSchema),
      async (context) => {
        const addressing = await marketplaceService.setAddressing(
          context.req.valid('json').mode,
          context.get('current').account.id,
        );
        return context.json(addressing satisfies AppAddressing);
      },
    )
    .get(MARKETPLACE_API_PATHS.updatePolicy, read, (context) =>
      context.json(marketplaceService.updatePolicy() satisfies AppUpdatePolicy),
    )
    .put(
      MARKETPLACE_API_PATHS.updatePolicy,
      write,
      validate('json', AppUpdatePolicySchema),
      (context) =>
        context.json(
          marketplaceService.setUpdatePolicy(
            context.req.valid('json').automatic,
            context.get('current').account.id,
          ) satisfies AppUpdatePolicy,
        ),
    )
    .get(MARKETPLACE_API_PATHS.repositories, read, async (context) =>
      context.json({
        repositories: await marketplaceService.listRepositories(),
      } satisfies AppRepositoryList),
    )
    .post(
      MARKETPLACE_API_PATHS.repositories,
      write,
      validate('json', AppRepositoryInputSchema),
      async (context) => {
        const repository = await marketplaceService.addRepository(
          context.req.valid('json'),
          context.get('current').account.id,
        );
        return context.json(repository satisfies AppRepository, 201);
      },
    )
    .delete(MARKETPLACE_API_PATHS.repository, write, (context) => {
      marketplaceService.removeRepository(
        context.req.param('repositoryId'),
        context.get('current').account.id,
      );
      return context.body(null, 204);
    })
    .get(MARKETPLACE_API_PATHS.installations, read, (context) => {
      context.header('Cache-Control', 'no-store');
      return context.json({
        installations: marketplaceService.listInstallations(),
      } satisfies InstallationList);
    })
    .post(
      MARKETPLACE_API_PATHS.installations,
      write,
      validate('json', InstallationRequestSchema),
      async (context) => {
        const installation = await marketplaceService.install(
          context.req.valid('json').repositoryId,
          context.get('current').account.id,
        );
        return context.json(installation satisfies Installation, 202);
      },
    )
    .put(MARKETPLACE_API_PATHS.installation, write, async (context) => {
      const installation = await marketplaceService.update(
        context.req.param('appId'),
        context.get('current').account.id,
      );
      return context.json(installation satisfies Installation, 202);
    })
    .delete(
      MARKETPLACE_API_PATHS.installation,
      write,
      validate('query', UninstallQuerySchema),
      async (context) => {
        await marketplaceService.uninstall(
          context.req.param('appId'),
          context.req.valid('query').deleteData,
          context.get('current').account.id,
        );
        return context.body(null, 204);
      },
    );
}
