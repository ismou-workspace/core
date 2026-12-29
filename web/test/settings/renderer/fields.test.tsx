import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { json, PATCH, page, section, sent, showSettings } from '../../support/settings';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const option = (value: string, label: string) => ({ value, label });
const field = (kind: string, id: string, label: string, more: object) => ({
  kind,
  id,
  label,
  ...more,
});

describe('fields', () => {
  it('draws every kind', async () => {
    showSettings(
      page(
        section(
          field('toggle', 'remote', 'Remote pictures', { value: true }),
          field('choice', 'short', 'Density', {
            value: 'a',
            options: [option('a', 'Cosy'), option('b', 'Tight')],
          }),
          field('choice', 'long', 'Signature language', {
            value: 'a',
            options: ['a', 'b', 'c', 'd'].map((v) => option(v, `Language ${v}`)),
          }),
          field('choices', 'many', 'Folders', { value: ['a'], options: [option('a', 'Inbox')] }),
          field('text', 'name', 'Display name', { value: 'Ada' }),
          field('text', 'note', 'Out of office', { value: '', lines: 4 }),
          field('number', 'days', 'Keep for', {
            value: 3,
            min: 1,
            max: 30,
            unit: 'days',
          }),
          field('number', 'quota', 'Quota', { value: 2_000_000_000, unit: 'bytes' }),
          field('date', 'from', 'From', { value: '2026-03-02', precision: 'day' }),
          field('texts', 'blocked', 'Blocked senders', { value: ['spam@example.com'] }),
          field('secret', 'key', 'Key', { set: true, lastCharacters: '7Kq2' }),
          field('color', 'label', 'Label colour', { value: 'mint' }),
          field('info', 'address', 'Server address', { value: 'mail.test', copyable: true }),
          { kind: 'hologram', id: 'later', label: 'Later' },
        ),
      ),
    );

    expect(await screen.findByRole('switch', { name: /Remote pictures/ })).toHaveProperty(
      'checked',
      true,
    );
    expect(screen.getByRole('button', { name: 'Cosy' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: /Signature language/ })).toBeDefined();
    expect(screen.getByRole('checkbox', { name: 'Inbox' })).toHaveProperty('checked', true);
    expect(screen.getByLabelText('Display name')).toHaveProperty('value', 'Ada');
    expect(screen.getByLabelText('Out of office').tagName).toBe('TEXTAREA');
    expect(screen.getByRole('group', { name: 'Keep for' }).textContent).toContain('3 days');
    expect(screen.getByLabelText('Quota')).toHaveProperty('value', '2');
    expect(screen.getByRole('button', { name: /From.*March/ })).toBeDefined();
    expect(screen.getByText('spam@example.com')).toBeDefined();
    expect(screen.getByLabelText('Key').getAttribute('placeholder')).toBe('•••• 7Kq2');
    expect(screen.getByRole('button', { name: /mint/i }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('mail.test')).toBeDefined();
    expect(screen.getByText('This setting needs a newer version of Ismou.')).toBeDefined();
  });

  it('sets fewer than four short choices side by side, and longer ones in a menu', async () => {
    showSettings(
      page(
        section(
          field('choice', 'short', 'Theme', {
            value: 'a',
            options: [option('a', 'Day'), option('b', 'Night'), option('c', 'Auto')],
          }),
          field('choice', 'long', 'Reading mode', {
            value: 'a',
            options: [
              option('a', 'Continuous scrolling'),
              option('b', 'Page by page'),
              option('c', 'Two pages side by side'),
            ],
          }),
          field('choice', 'four', 'Density', {
            value: 'a',
            options: ['a', 'b', 'c', 'd'].map((v) => option(v, v)),
          }),
        ),
      ),
    );
    expect(await screen.findByRole('group', { name: 'Theme' })).toBeDefined();
    expect(screen.queryByRole('group', { name: 'Reading mode' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Density' })).toBeNull();
  });

  it('draws the fallback of a piece it does not know', async () => {
    showSettings(
      page(
        section({
          kind: 'hologram',
          id: 'later',
          label: 'Later',
          fallback: field('info', 'later', 'Later', { value: 'On the web only' }),
        }),
      ),
    );
    expect(await screen.findByText('On the web only')).toBeDefined();
  });

  it('shows a field only when others hold what it asks', async () => {
    showSettings(
      page(
        section(
          field('toggle', 'relay', 'Use a relay', { value: false }),
          field('text', 'host', 'Relay host', {
            value: '',
            when: { field: 'relay', in: [true] },
          }),
        ),
      ),
      { [PATCH]: () => new Promise<Response>(() => {}) },
    );
    const relay = await screen.findByRole('switch', { name: /Use a relay/ });
    expect(screen.queryByLabelText('Relay host')).toBeNull();
    fireEvent.click(relay);
    expect(screen.getByLabelText('Relay host')).toBeDefined();
  });

  it('changes a toggle at once and sends what changed with the revision', async () => {
    let answer = page(section(field('toggle', 'remote', 'Remote pictures', { value: false })));
    answer = { ...answer, revision: 'r1' };
    const bodies: unknown[] = [];
    showSettings(() => answer, {
      [PATCH]: (request) => {
        bodies.push(sent(request));
        return json(answer);
      },
    });
    const toggle = await screen.findByRole('switch', { name: /Remote pictures/ });
    fireEvent.click(toggle);
    expect(toggle).toHaveProperty('checked', true);
    await waitFor(() => expect(bodies).toEqual([{ values: { remote: true }, revision: 'r1' }]));
  });
});
