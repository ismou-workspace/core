import { describe, expect, it } from 'vitest';
import { placeGroups } from '../../../src/shared/bar/group-order';

const ranked = ['local', 'commands', 'drive', 'mail', 'settings'];

describe('placeGroups', () => {
  it('keeps the fixed order when nothing is in the way', () => {
    expect(placeGroups([], ranked, undefined)).toEqual(ranked);
  });

  it('puts a late group below the selected one, whatever its rank', () => {
    expect(placeGroups(['mail', 'settings'], ['drive', 'mail', 'settings'], 'mail')).toEqual([
      'mail',
      'drive',
      'settings',
    ]);
  });

  it('puts a late group in its place when that is below the selected one', () => {
    expect(
      placeGroups(['commands', 'settings'], ['commands', 'mail', 'settings'], 'commands'),
    ).toEqual(['commands', 'mail', 'settings']);
  });

  it('drops the groups that are gone', () => {
    expect(placeGroups(['drive', 'mail'], ['mail'], 'drive')).toEqual(['mail']);
  });
});
