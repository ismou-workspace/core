import { describe, expect, it } from 'vitest';
import { activityOf } from '../src/client/activity.ts';
import { ARTEMIS_CLIENT_MESSAGES } from '../src/client/messages/index.ts';
import { ARTEMIS_METADATA_KEY, type ArtemisUIMessage } from '../src/index.ts';

const message = (parts: ArtemisUIMessage['parts']): ArtemisUIMessage => ({
  id: 'a',
  role: 'assistant',
  parts,
});

const reading = message([
  {
    type: 'tool-web_fetch',
    toolCallId: '1',
    state: 'input-available',
    input: {},
    callProviderMetadata: { [ARTEMIS_METADATA_KEY]: { subject: 'example.org' } },
  },
]);

describe.each([
  ['en', 'Thinking', 'Writing', 'Reading “example.org”'],
  ['fr', 'Elle réfléchit', 'Elle écrit', 'Elle lit « example.org »'],
] as const)('activityOf in %s', (locale, thinking, writing, read) => {
  const t = ARTEMIS_CLIENT_MESSAGES[locale].activity;

  it('says what the answer is doing now', () => {
    expect(activityOf(undefined, t)).toBe(thinking);
    expect(activityOf(message([{ type: 'text', text: 'Hi' }]), t)).toBe(writing);
    expect(activityOf(reading, t)).toBe(read);
  });
});
