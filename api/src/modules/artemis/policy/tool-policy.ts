import type { ToolEffect } from '@ismou-workspace/contracts';
import type { EffectSettings, OutwardEffect } from '../preferences/account-preference.entity';

/*
 * Whether Artemis runs a tool or asks the person first: from what the account set and, for what
 * somebody else receives and the account left to her, whether the model says the person asked.
 */

export type Verdict = 'run' | 'ask';

/** Effects somebody else receives. */
const OUTWARD: ReadonlySet<ToolEffect> = new Set<OutwardEffect>(['send', 'invite', 'share']);

export const isOutward = (effect: ToolEffect): effect is OutwardEffect => OUTWARD.has(effect);

/** How an account that changed nothing is asked. */
export const DEFAULT_EFFECTS: EffectSettings = {
  send: 'decide',
  invite: 'decide',
  share: 'decide',
  change: 'allow',
  trash: 'allow',
};

/** The effects a tool may be allowed for good, or for the rest of an answer. */
export const canAllowFor = (effect: ToolEffect) => effect === 'change' || effect === 'trash';

export function verdictOf({
  effect,
  effects,
  always,
  rest,
  personAsked,
}: {
  effect: ToolEffect;
  effects: EffectSettings;
  /** This tool was always allowed. */
  always: boolean;
  /** "Allow every change" was pressed in this answer. */
  rest: boolean;
  /** The model says the person's own messages asked for this action. */
  personAsked: boolean;
}): Verdict {
  if (effect === 'destroy') return 'ask';
  if (isOutward(effect)) {
    const setting = effects[effect];
    return setting === 'allow' || (setting === 'decide' && personAsked) ? 'run' : 'ask';
  }
  return effects[effect] === 'allow' || always || rest ? 'run' : 'ask';
}
