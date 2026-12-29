import { describe, expect, it, vi } from 'vitest';
import { nameMenu } from '../../../../src/artemis/features/conversations/name-menu';
import { en } from '../../../../src/artemis/translations/en';
import { MAIN } from '../../../support/thread';

const options = (main: boolean) =>
  nameMenu({
    t: en,
    main,
    conversationId: MAIN,
    go: vi.fn(),
    onConversations: vi.fn(),
    onRename: vi.fn(),
    onDelete: vi.fn(),
    onDeleteAll: vi.fn(),
  }).map((item) => (typeof item === 'string' ? item : 'id' in item ? item.id : undefined));

describe('her name menu', () => {
  it('offers no new conversation on the main one: the Conversations dialog has it', () => {
    const items = options(true);

    expect(items).not.toContain('new');
    expect(items).toContain('conversations');
    expect(items).toContain('delete-all');
  });

  it('keeps a new conversation on a side one', () => {
    expect(options(false)).toContain('new');
  });
});
