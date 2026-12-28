import { ARTEMIS_API_PATHS, type Preferences } from '@ismou-workspace/artemis-contracts';
import { describe, expect, it } from 'vitest';
import { ADA, createArtemisTest, GRACE } from '../../../support/artemis/artemis-test-app';
import { answerOf, metadataOf } from '../../../support/artemis/ui-messages';

const DEFAULTS: Preferences = {
  responseLength: 'normal',
  showProgress: true,
  showSteps: false,
  developerMode: false,
};

const CHANGED: Preferences = {
  responseLength: 'short',
  showProgress: false,
  showSteps: true,
  developerMode: true,
};

describe('preferences', () => {
  it('are the defaults until changed, then each account its own', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const read = async (cookie: string) =>
      (await (await test.call('GET', ARTEMIS_API_PATHS.preferences, cookie)).json()) as Preferences;

    expect(await read(ada)).toEqual(DEFAULTS);
    test.setPreferences(ADA.id, CHANGED);
    expect(await read(ada)).toEqual(CHANGED);
    expect(await read(test.signedIn(GRACE))).toEqual(DEFAULTS);
  });

  it('write the answer at the fixed effort, whatever they are set to', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    test.setPreferences(ADA.id, CHANGED);

    const { conversation } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Hello',
    });

    const [request] = test.melious.requests;
    expect(request?.output_config).toEqual({ effort: 'high' });
    expect(metadataOf(answerOf(conversation)).status).toBe('complete');
  });
});
