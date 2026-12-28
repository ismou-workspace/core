import {
  CORE_SETTINGS_PATHS,
  fillPath,
  SettingsActionCallSchema,
  SettingsPageSchema,
  SettingsResultSchema,
  type SettingsValues,
} from '@ismou-workspace/contracts';
import {
  AppRepositoryListSchema,
  InstallationListSchema,
  InstallationSchema,
  MARKETPLACE_API_PATHS,
} from '@ismou-workspace/core-contracts';
import { fetchJson } from '@ismou-workspace/web-kit';

const ARTEMIS = { appId: 'artemis', scope: 'administration' };

export function fetchArtemisPage(locale: string, signal?: AbortSignal) {
  const path = fillPath(CORE_SETTINGS_PATHS.page, { ...ARTEMIS, page: 'main' });
  return fetchJson(`${path}?${new URLSearchParams({ locale })}`, SettingsPageSchema, { signal });
}

/** Keeps the key of a provider, once the provider took it. */
export function addProvider(provider: string, input: SettingsValues) {
  const path = fillPath(CORE_SETTINGS_PATHS.action, { ...ARTEMIS, action: 'add-provider' });
  return fetchJson(path, SettingsResultSchema, {
    method: 'POST',
    body: SettingsActionCallSchema.parse({ pick: provider, input }),
  });
}

export function fetchRepositories(signal?: AbortSignal) {
  return fetchJson(MARKETPLACE_API_PATHS.repositories, AppRepositoryListSchema, { signal });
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
