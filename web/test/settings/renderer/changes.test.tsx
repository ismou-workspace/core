import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { failure, json, PATCH, page, section, sent, showSettings } from '../../support/settings';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const toggle = (id: string, label: string, value = false) => ({
  kind: 'toggle',
  id,
  label,
  value,
});
const name = { kind: 'text', id: 'name', label: 'Display name', value: 'Ada' };

async function write(label: string, value: string) {
  const input = await screen.findByLabelText(label);
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
  return input;
}

describe('saving a page', () => {
  it('sends a text once left, and says it is saved', async () => {
    const bodies: unknown[] = [];
    showSettings(page(section(name)), {
      [PATCH]: (request) => {
        bodies.push(sent(request));
        return json(page(section({ ...name, value: 'Grace' })));
      },
    });
    const input = await write('Display name', 'Grace');
    expect(await screen.findByText('Saved')).toBeDefined();
    expect(bodies).toEqual([{ values: { name: 'Grace' } }]);
    expect(input).toHaveProperty('value', 'Grace');
  });

  it('keeps what was typed under the refusal of a 422', async () => {
    showSettings(page(section(name)), {
      [PATCH]: () => failure(422, 'No.', { name: 'This name is taken.' }),
    });
    const input = await write('Display name', 'Grace');
    expect(await screen.findByText('This name is taken.')).toBeDefined();
    expect(input).toHaveProperty('value', 'Grace');
  });

  it('puts a toggle back and says why when refused', async () => {
    showSettings(page(section(toggle('remote', 'Remote pictures'))), {
      [PATCH]: () => failure(409, 'Not while sending.'),
    });
    const control = await screen.findByRole('switch', { name: /Remote pictures/ });
    fireEvent.click(control);
    expect(await screen.findByText('Not while sending.')).toBeDefined();
    await waitFor(() => expect(control).toHaveProperty('checked', false));
  });

  it('reads the page again when it changed elsewhere', async () => {
    let answer = { ...page(section(toggle('remote', 'Remote pictures'))), revision: 'r1' };
    showSettings(() => answer, {
      [PATCH]: () => {
        answer = { ...page(section(toggle('other', 'New since'))), revision: 'r2' };
        return failure(409, 'This page changed meanwhile.');
      },
    });
    fireEvent.click(await screen.findByRole('switch', { name: /Remote pictures/ }));
    expect(
      await screen.findByText('This page changed elsewhere. Check it and try again.'),
    ).toBeDefined();
    expect(await screen.findByRole('switch', { name: /New since/ })).toBeDefined();
  });

  it('sends the changes of a slow page one after the other', async () => {
    const bodies: unknown[] = [];
    let release = () => {};
    const answer = page(section(toggle('one', 'First'), toggle('two', 'Second')));
    showSettings(answer, {
      [PATCH]: async (request) => {
        bodies.push(sent(request));
        if (bodies.length === 1) await new Promise<void>((done) => (release = done));
        return json(answer);
      },
    });
    fireEvent.click(await screen.findByRole('switch', { name: /First/ }));
    fireEvent.click(screen.getByRole('switch', { name: /Second/ }));
    expect(screen.getByRole('switch', { name: /Second/ })).toHaveProperty('checked', true);
    await waitFor(() => expect(bodies).toHaveLength(1));
    await new Promise((done) => setTimeout(done, 20));
    expect(bodies).toHaveLength(1);
    release();
    await waitFor(() => expect(bodies).toHaveLength(2));
  });

  it('keeps what was read, disabled, while offline', async () => {
    showSettings(page(section(toggle('remote', 'Remote pictures'), name)));
    await screen.findByRole('switch', { name: /Remote pictures/ });
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    fireEvent(window, new Event('offline'));
    await waitFor(() =>
      expect(screen.getByRole('switch', { name: /Remote pictures/ })).toHaveProperty(
        'disabled',
        true,
      ),
    );
    expect(screen.getByLabelText('Display name')).toHaveProperty('disabled', true);
    expect(screen.getByText(/Settings can't be changed until you're back online/)).toBeDefined();
    online.mockRestore();
    // The query client listens to it too.
    fireEvent(window, new Event('online'));
  });
});

describe('a page that can not be read', () => {
  it.each([
    [404, 'Page not found'],
    [502, "Mail isn't responding"],
    [500, 'Something went wrong'],
  ])('on %i says so', async (status, title) => {
    showSettings(() => failure(status, 'No.'));
    expect(await screen.findByText(title)).toBeDefined();
  });

  it('asks to open an app never allowed, without asking it anything', async () => {
    showSettings(() => failure(403, 'No.'), {
      'GET /api/settings': () =>
        json({
          apps: [
            {
              id: 'mail',
              name: 'Mail',
              iconUrl: 'http://mail.test/icon.svg',
              tint: 'blue',
              place: 'apps',
              scopes: { account: { state: 'not-allowed' } },
            },
          ],
        }),
    });
    expect(await screen.findByText('Open Mail first')).toBeDefined();
  });
});
