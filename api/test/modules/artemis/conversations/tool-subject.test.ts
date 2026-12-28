import { describe, expect, it } from 'vitest';
import { toolSubject } from '../../../../src/modules/artemis/conversations/tool-subject';

describe('what a tool is about', () => {
  it('is what it searches, reaches or writes, as its input says', () => {
    expect(toolSubject('web_search', { query: ' insulation price ' })).toBe('insulation price');
    expect(toolSubject('web_fetch', { url: 'https://example.org/a?b=1' })).toBe('example.org');
    expect(toolSubject('read', { path: '/home/user/files/budget.xlsx' })).toBe('budget.xlsx');
    expect(toolSubject('calendar_create', { title: 'Dentist', start: '…' })).toBe('Dentist');
    expect(toolSubject('web_search', { query: 'a'.repeat(300) })).toHaveLength(200);
  });

  it('is nothing for a ref, or for what she says', () => {
    expect(toolSubject('read_entity', { ref: 't1' })).toBeUndefined();
    expect(toolSubject('send_message', { name: 'x' })).toBeUndefined();
  });
});
