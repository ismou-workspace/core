import { TOOL_EFFECTS, type ToolEffect } from '@ismou-workspace/contracts';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_EFFECTS,
  isOutward,
  type Verdict,
  verdictOf,
} from '../../../../src/modules/artemis/policy/tool-policy';
import type {
  EffectSettings,
  OutwardSetting,
} from '../../../../src/modules/artemis/preferences/account-preference.entity';

/** Every outward effect set to `setting`, the others to it too when they can be. */
const every = (setting: OutwardSetting): EffectSettings => ({
  send: setting,
  invite: setting,
  share: setting,
  change: setting === 'decide' ? 'ask' : setting,
  trash: setting === 'decide' ? 'ask' : setting,
});

const BOOLEANS = [false, true];

/** Every effect, with every setting, permission and answer. */
const cases = TOOL_EFFECTS.flatMap((effect) =>
  (['ask', 'allow', 'decide'] as const).flatMap((setting) =>
    BOOLEANS.flatMap((always) =>
      BOOLEANS.flatMap((rest) =>
        BOOLEANS.map((personAsked) => ({ effect, setting, always, rest, personAsked })),
      ),
    ),
  ),
);

describe('whether a tool runs or the person is asked', () => {
  it.each(cases)('$effect, $setting, always $always, rest $rest, asked $personAsked', (given) => {
    const { effect, setting, always, rest, personAsked } = given;
    const verdict = verdictOf({ effect, effects: every(setting), always, rest, personAsked });
    let expected: Verdict;
    if (effect === 'destroy') expected = 'ask';
    else if (isOutward(effect)) {
      expected = setting === 'allow' || (setting === 'decide' && personAsked) ? 'run' : 'ask';
    } else expected = setting === 'allow' || always || rest ? 'run' : 'ask';
    expect(verdict).toBe(expected);
  });

  it('asks about what others receive unless the person asked, and about deleting, by default', () => {
    const run = (personAsked: boolean) =>
      TOOL_EFFECTS.filter(
        (effect: ToolEffect) =>
          verdictOf({
            effect,
            effects: DEFAULT_EFFECTS,
            always: false,
            rest: false,
            personAsked,
          }) === 'run',
      );
    expect(run(false)).toEqual(['change', 'trash']);
    expect(run(true)).toEqual(TOOL_EFFECTS.filter((effect) => effect !== 'destroy'));
  });
});
