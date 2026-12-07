import {
  type AppAddressingMode,
  AppAddressingSchema,
  type AppRepositoryInput,
  AppRepositoryListSchema,
  AppRepositorySchema,
  AppUpdatePolicySchema,
  fillPath,
  InstallationListSchema,
  InstallationSchema,
  MARKETPLACE_API_PATHS,
} from '@ismou-workspace/contracts';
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

export function fetchInstallations(signal?: AbortSignal) {
  return fetchJson(MARKETPLACE_API_PATHS.installations, InstallationListSchema, { signal });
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

export function fetchUpdatePolicy(signal?: AbortSignal) {
  return fetchJson(MARKETPLACE_API_PATHS.updatePolicy, AppUpdatePolicySchema, { signal });
}

export function setUpdatePolicy(automatic: boolean) {
  return fetchJson(MARKETPLACE_API_PATHS.updatePolicy, AppUpdatePolicySchema, {
    method: 'PUT',
    body: { automatic },
  });
}
