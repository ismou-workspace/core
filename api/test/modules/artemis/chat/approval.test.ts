import { describe, expect, it } from 'vitest';
import { approvalOf } from '../../../../src/modules/artemis/chat/approval';
import { NOTE_TYPE } from '../../../support/test-types';

/** A message tool whose preview names its recipients. */
const approvalFor = (input: Record<string, unknown>) =>
  approvalOf({
    tool: {
      name: 'notes_send',
      tool: 'send',
      type: NOTE_TYPE,
      definition: { preview: { shape: 'message', to: { field: 'to' } } },
    } as never,
    effect: 'send',
    input,
    target: undefined,
    parentTitle: undefined,
    source: { providerId: 'notes', name: 'Notes', iconUrl: null } as never,
    fileNames: [],
    canEdit: false,
    person: { locale: 'en', timeZone: 'UTC' },
  });

describe('an approval', () => {
  it('says who it goes to, when the preview names the field', () => {
    expect(approvalFor({ to: ['a@example.com', 'b@example.com'] }).recipients).toBe(
      'a@example.com, b@example.com',
    );
    expect(approvalFor({ to: [] }).recipients).toBeNull();
  });
});
