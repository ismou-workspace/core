import type { EffectSettings } from '../preferences/account-preference.entity';
import type { AccountPreferenceRepository } from '../preferences/account-preference.repository';
import type { AllowedToolRepository } from './allowed-tool.repository';
import { DEFAULT_EFFECTS } from './tool-policy';

export interface PolicyServiceOptions {
  allowed: AllowedToolRepository;
  preferences: Pick<AccountPreferenceRepository, 'effects' | 'setEffects'>;
}

/** What each account lets Artemis do without asking. */
export function createPolicyService({ allowed, preferences }: PolicyServiceOptions) {
  const effects = (accountId: string): EffectSettings => ({
    ...DEFAULT_EFFECTS,
    ...preferences.effects(accountId),
  });
  return {
    effects,
    setEffects(accountId: string, changed: Partial<EffectSettings>): void {
      preferences.setEffects(accountId, { ...effects(accountId), ...changed });
    },
    isAlwaysAllowed: allowed.has,
    alwaysAllowed: allowed.list,
    allowAlways: allowed.add,
    askAgain: allowed.remove,
    forget: allowed.deleteByAccount,
  };
}

export type PolicyService = ReturnType<typeof createPolicyService>;
