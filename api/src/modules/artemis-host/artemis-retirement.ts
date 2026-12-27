import type { Logger } from '@ismou-workspace/server-kit';
import type { AppRepository } from '../apps/app.repository';
import type { AppService } from '../apps/app.service';
import { ARTEMIS_APP_ID } from '../artemis/platform';
import type { AppBundleStore } from '../marketplace/app-bundle.store';
import type { AppRepositoryRepository } from '../marketplace/app-repository.repository';
import type { InstallationRepository } from '../marketplace/installation.repository';

/** Where the marketplace listed Artemis while it was an app of its own. */
const RETIRED_REPOSITORY = 'https://github.com/ismou-workspace/artemis';

/**
 * A core that ran Artemis as an app of its own drops it, before its apps start: Artemis is part
 * of the core. Its enrollment and its files on the core go; the data folder of an installed one
 * stays on disk, nothing reading it. Does nothing once done.
 */
export async function retireArtemisApp({
  apps,
  appService,
  installations,
  bundles,
  repositories,
  logger,
}: {
  apps: Pick<AppRepository, 'find'>;
  appService: Pick<AppService, 'revoke'>;
  installations: InstallationRepository;
  bundles: Pick<AppBundleStore, 'remove'> | undefined;
  repositories: AppRepositoryRepository;
  logger: Logger;
}): Promise<void> {
  if (apps.find(ARTEMIS_APP_ID)) {
    appService.revoke(ARTEMIS_APP_ID, null, true);
    logger.info('Artemis is part of the core: the app of its own was revoked.');
  }
  for (const repository of repositories.list()) {
    if (repository.url.replace(/\/+$/, '').toLowerCase() === RETIRED_REPOSITORY) {
      repositories.delete(repository.id);
    }
  }
  if (installations.list().some((installation) => installation.appId === ARTEMIS_APP_ID)) {
    await bundles?.remove(ARTEMIS_APP_ID, false);
    installations.delete(ARTEMIS_APP_ID);
  }
}
