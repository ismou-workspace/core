import { describe, expect, it } from 'vitest';
import { answerParts } from '../src/client/answer-parts.ts';
import type { EntityCardData } from '../src/index.ts';

const REF = 't0123456789';
const CARD = { ref: REF, occurrence: null } as EntityCardData;
const LINK = `[The treehouse](thing:${REF})`;

describe('answerParts', () => {
  it('holds back a link still being written', () => {
    expect(answerParts('Here is [The tree', [], { running: true })).toEqual([
      { kind: 'text', markdown: 'Here is', complete: false },
    ]);
    expect(answerParts(`Here is [The tree](thing:${REF}`, [], { running: true })).toEqual([
      { kind: 'text', markdown: 'Here is', complete: false },
    ]);
    expect(answerParts('[The tr', [], { running: true })).toEqual([]);
  });

  it('keeps the same text once the answer is over', () => {
    expect(answerParts('An array [0', [])).toEqual([
      { kind: 'text', markdown: 'An array [0', complete: true },
    ]);
  });

  it('makes a card of a link alone, with the card the server drew', () => {
    const [part] = answerParts(LINK, [CARD]);
    expect(part).toMatchObject({ kind: 'cards', cards: [{ title: 'The treehouse', data: CARD }] });
  });

  it('makes cards of a list of links, the unfinished item left out', () => {
    const [part] = answerParts(`- ${LINK}\n- [Ano`, [CARD], { running: true });
    expect(part).toMatchObject({ kind: 'cards', cards: [{ ref: REF }] });
  });

  it('leaves a link inside a sentence in its text', () => {
    expect(answerParts(`See ${LINK} today.`, [CARD])).toEqual([
      { kind: 'text', markdown: `See ${LINK} today.`, complete: true },
    ]);
  });

  it('keeps the title of a ref it was not given a card for', () => {
    const [part] = answerParts('[Gone](thing:tffffffffff)', [CARD]);
    expect(part).toMatchObject({ kind: 'cards', cards: [{ title: 'Gone', data: null }] });
  });

  it('gives an occurrence its own card', () => {
    const start = '2026-10-14T09:00:00+02:00';
    const card = { ref: REF, occurrence: start } as EntityCardData;
    const [part] = answerParts(`[Gym](thing:${REF}?start=${start})`, [CARD, card]);
    expect(part).toMatchObject({ cards: [{ occurrence: start, data: card }] });
  });

  it('keeps blocks as blocks', () => {
    expect(answerParts('```ts\nconst a = 1;\n```', [])).toMatchObject([
      { kind: 'block', block: 'code' },
    ]);
  });
});
