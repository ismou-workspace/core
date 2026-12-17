import { fillPath } from '@ismou-workspace/contracts';
import {
  type AppAddressingMode,
  AppAddressingSchema,
  type AppRepositoryInput,
  AppRepositoryListSchema,
  AppRepositorySchema,
  InstallationListSchema,
  InstallationSchema,
  MARKETPLACE_API_PATHS,
} from '@ismou-workspace/core-contracts';
import { fetchJson, fetchNoContent } from '@ismou-workspace/web-kit';

export function fetchRepositories(signal?: AbortSignal) {
  return fetchJson(MARKETPLACE_API_PATHS.repositories, AppRepositoryListSchema, { signal });
}

export function addRepository(input: AppRepositoryInput) {
  return fetchJson(MARKETPLACE_API_PATHS.repositories, AppRepositorySchema, {
    method: 'POST',
    body: input,
  });
}

export function removeRepository(repositoryId: string) {
  return fetchNoContent(fillPath(MARKETPLACE_API_PATHS.repository, { repositoryId }), {
    method: 'DELETE',
  });
}

/** The installed apps; `fresh`: each one's repository read again, for its update. */
export function fetchInstallations({
  fresh = false,
  signal,
}: {
  fresh?: boolean;
  signal?: AbortSignal;
} = {}) {
  return fetchJson(
    `${MARKETPLACE_API_PATHS.installations}${fresh ? '?fresh=true' : ''}`,
    InstallationListSchema,
    { signal },
  );
}

export function installApp(repositoryId: string) {
  return fetchJson(MARKETPLACE_API_PATHS.installations, InstallationSchema, {
    method: 'POST',
    body: { repositoryId },
  });
}

export function updateInstallation(appId: string) {
  return fetchJson(fillPath(MARKETPLACE_API_PATHS.installation, { appId }), InstallationSchema, {
    method: 'PUT',
  });
}

export function restartInstallation(appId: string) {
  return fetchJson(
    fillPath(MARKETPLACE_API_PATHS.installationRestart, { appId }),
    InstallationSchema,
    { method: 'POST' },
  );
}

export function uninstallApp(appId: string, deleteData: boolean) {
  const query = new URLSearchParams({ deleteData: String(deleteData) });
  return fetchNoContent(`${fillPath(MARKETPLACE_API_PATHS.installation, { appId })}?${query}`, {
    method: 'DELETE',
  });
}

export function fetchAppAddressing(signal?: AbortSignal) {
  return fetchJson(MARKETPLACE_API_PATHS.addressing, AppAddressingSchema, { signal });
}

export function setAppAddressing(mode: AppAddressingMode) {
  return fetchJson(MARKETPLACE_API_PATHS.addressing, AppAddressingSchema, {
    method: 'PUT',
    body: { mode },
  });
}
