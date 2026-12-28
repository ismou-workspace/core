import type { Preferences } from '@ismou-workspace/artemis-contracts';
import type { AccountPreferenceRepository } from './account-preference.repository';

/** How Artemis behaves for an account that changed nothing. */
const DEFAULT_PREFERENCES: Preferences = {
  responseLength: 'normal',
  showProgress: true,
  showSteps: false,
  developerMode: false,
};

export interface PreferencesServiceOptions {
  preferences: AccountPreferenceRepository;
}

/** How each account likes Artemis. */
export function createPreferencesService({ preferences }: PreferencesServiceOptions) {
  const get = (accountId: string): Preferences =>
    preferences.find(accountId) ?? DEFAULT_PREFERENCES;
  return {
    get,

    update(accountId: string, input: Preferences): Preferences {
      preferences.replace(accountId, input);
      return get(accountId);
    },

    forget(accountId: string): void {
      preferences.delete(accountId);
    },
  };
}

export type PreferencesService = ReturnType<typeof createPreferencesService>;
