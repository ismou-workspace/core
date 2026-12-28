import { describe, expect, it } from 'vitest';
import {
  isToolPart,
  PageActionResultSchema,
  toolNameOf,
  UIMessageSchema,
  WaitAnswerSchema,
} from '../src/index.ts';

describe('an answer to a wait', () => {
  it('agrees only with a decision Artemis knows', () => {
    expect(WaitAnswerSchema.safeParse({ kind: 'approval', decision: 'always' }).success).toBe(true);
    expect(WaitAnswerSchema.safeParse({ kind: 'approval', decision: 'yes' }).success).toBe(false);
  });

  it('carries the label and the undo a page gave its action', () => {
    const result = {
      ok: true,
      output: null,
      label: 'Went to 14 October',
      undo: { action: 'show_date', input: { date: '2026-12-07' } },
    };
    expect(PageActionResultSchema.parse(result)).toEqual(result);
  });
});

describe('the part of a type’s tool', () => {
  it('parses, naming the tool', () => {
    const message = UIMessageSchema.parse({
      id: 'answer',
      role: 'assistant',
      metadata: { parentId: null, versionIds: ['answer'], createdAt: '2026-12-07T10:00:00Z' },
      parts: [
        {
          type: 'tool-calendar_reschedule',
          toolCallId: 'toolu_1',
          state: 'input-available',
          input: { ref: 't3f9a2c1b7e' },
        },
      ],
    });
    const [part] = message.parts;
    expect(part && isToolPart(part) && toolNameOf(part)).toBe('calendar_reschedule');
  });
});
