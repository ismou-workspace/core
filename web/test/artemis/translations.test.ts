import { untranslated } from '@ismou-workspace/translations';
import { describe, expect, it } from 'vitest';
import { en } from '../../src/artemis/translations/en';
import { fr } from '../../src/artemis/translations/fr';

describe('translations', () => {
  it('translates every text into French', () => {
    expect(untranslated(en, fr)).toEqual([]);
  });
});
