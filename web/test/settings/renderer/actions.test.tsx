import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { failure, json, page, post, sent, showSettings } from '../../support/settings';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const secret = (id: string, label: string) => ({ kind: 'secret', id, label, set: false });
const text = (id: string, label: string, more: object = {}) => ({
  kind: 'text',
  id,
  label,
  value: '',
  ...more,
});
const formOf = (submit: string, ...fields: unknown[]) => ({
  blocks: [{ block: 'section', fields }],
  submit,
});

const actions = (...list: unknown[]) => page({ block: 'section', actions: list });
const press = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }));
const dialog = () => screen.getByRole('dialog');
const type = (label: string, value: string) =>
  fireEvent.change(within(dialog()).getByLabelText(label), { target: { value } });
const submit = (name: string) => fireEvent.click(within(dialog()).getByRole('button', { name }));

describe('actions', () => {
  it('draws an action with an icon on a tile, one without none', async () => {
    showSettings(
      actions(
        { id: 'change-password', label: 'Change password', icon: 'lock-simple' },
        { id: 'sign-out', label: 'Sign out' },
      ),
    );

    const tile = 'span[data-free-corners]';
    expect(
      (await screen.findByRole('button', { name: 'Change password' })).querySelector(tile),
    ).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Sign out' }).querySelector(tile)).toBeNull();
  });

  it('chains form, confirmation and password, then sends it all', async () => {
    const bodies: unknown[] = [];
    let tries = 0;
    showSettings(
      actions({
        id: 'delete-mailbox',
        label: 'Delete mailbox',
        tone: 'danger',
        password: true,
        confirm: { title: 'Delete it?', label: 'Delete' },
        form: formOf('Continue', text('address', 'Type its address', { required: true })),
      }),
      {
        [post('delete-mailbox')]: (request) => {
          bodies.push(sent(request));
          tries += 1;
          if (tries === 1) return failure(403, 'The password is wrong.');
          if (tries === 2) {
            return new Response(JSON.stringify({ error: { message: 'Wait.' } }), {
              status: 429,
              headers: { 'content-type': 'application/json', 'retry-after': '600' },
            });
          }
          return json({ message: 'Deleted' });
        },
      },
    );

    await press('Delete mailbox');
    submit('Continue');
    expect(within(dialog()).getByText('This is needed.')).toBeDefined();
    type('Type its address', 'a@b.fr');
    submit('Continue');
    expect(within(dialog()).getByText('Delete it?')).toBeDefined();
    submit('Delete');
    expect(within(dialog()).getByText("Confirm it's you")).toBeDefined();
    type('Your Ismou password', 'wrong');
    submit('Delete mailbox');
    expect(await screen.findByText('Incorrect password.')).toBeDefined();
    type('Your Ismou password', 'guess');
    submit('Delete mailbox');
    expect(await screen.findByText('Too many tries. Wait 10 minutes.')).toBeDefined();
    type('Your Ismou password', 'right');
    submit('Delete mailbox');
    expect(await screen.findByText('Deleted')).toBeDefined();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(bodies.at(-1)).toEqual({ input: { address: 'a@b.fr' }, password: 'right' });
  });

  it('keeps a secret typed before testing, and submits the next step to the same action', async () => {
    const bodies: [string, unknown][] = [];
    const connect = {
      id: 'connect-mailbox',
      label: 'Link a mailbox',
      form: {
        ...formOf('Connect', text('address', 'Address'), secret('password', 'Password')),
        actions: [{ id: 'try-servers', label: 'Test the connection' }],
      },
    };
    const record = (action: string, answer: unknown) => ({
      [post(action)]: (request: { init: RequestInit | undefined }) => {
        bodies.push([action, sent(request)]);
        return json(answer);
      },
    });
    showSettings(actions(connect), {
      ...record('try-servers', {
        message: 'Works',
        form: formOf(
          'Connect',
          text('address', 'Address', { value: 'a@b.fr' }),
          secret('password', 'Password'),
        ),
      }),
      ...record('connect-mailbox', { message: 'Linked' }),
    });

    await press('Link a mailbox');
    type('Address', 'a@b.fr');
    type('Password', 's3cret');
    submit('Test the connection');
    expect(await screen.findByText('Works')).toBeDefined();
    expect(within(dialog()).getByLabelText('Password')).toHaveProperty('value', 's3cret');
    submit('Connect');
    expect(await screen.findByText('Linked')).toBeDefined();
    const input = { address: 'a@b.fr', password: 's3cret' };
    expect(bodies).toEqual([
      ['try-servers', { input }],
      ['connect-mailbox', { input }],
    ]);
  });

  it('shows the app refusal under its field', async () => {
    showSettings(actions({ id: 'add', label: 'Add', form: formOf('Save', text('name', 'Name')) }), {
      [post('add')]: () => failure(422, 'No.', { name: 'Already there.' }),
    });
    await press('Add');
    type('Name', 'x');
    submit('Save');
    expect(await screen.findByText('Already there.')).toBeDefined();
  });

  it('asks before throwing away what was typed', async () => {
    showSettings(actions({ id: 'add', label: 'Add', form: formOf('Save', text('name', 'Name')) }));
    await press('Add');
    type('Name', 'x');
    submit('Cancel');
    expect(within(dialog()).getByText('Discard what you typed?')).toBeDefined();
    submit('Keep editing');
    expect(within(dialog()).getByLabelText('Name')).toHaveProperty('value', 'x');
    submit('Cancel');
    submit('Discard');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('sends the choice made, then shows once what is revealed', async () => {
    const bodies: unknown[] = [];
    showSettings(
      actions({
        id: 'add-provider',
        label: 'Add a provider',
        pick: [{ id: 'mistral', title: 'Mistral', form: formOf('Save', secret('key', 'Key')) }],
      }),
      {
        [post('add-provider')]: (request) => {
          bodies.push(sent(request));
          return json({ reveal: { title: 'Your token', value: 'tok-123' } });
        },
      },
    );
    await press('Add a provider');
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Mistral' }));
    type('Key', 'k');
    submit('Save');
    expect(await screen.findByText('tok-123')).toBeDefined();
    expect(bodies).toEqual([{ pick: 'mistral', input: { key: 'k' } }]);
    submit('Done');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('offers undo and runs it, also by Ctrl Z', async () => {
    const calls: string[] = [];
    showSettings(actions({ id: 'move-up', label: 'Move up' }), {
      [post('move-up')]: () => {
        calls.push('up');
        return json({ message: 'Moved', undo: { action: 'move-down', call: { input: {} } } });
      },
      [post('move-down')]: () => {
        calls.push('down');
        return json({});
      },
    });
    await press('Move up');
    await screen.findByText('Moved');
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    await waitFor(() => expect(calls).toEqual(['up', 'down']));
  });

  it('sends files beside the call', async () => {
    let body: unknown;
    showSettings(
      actions({
        id: 'import-skill',
        label: 'Import',
        form: formOf('Import it', { kind: 'file', id: 'zip', label: 'Skill', required: true }),
      }),
      {
        [post('import-skill')]: ({ init }) => {
          body = init?.body;
          return json({});
        },
      },
    );
    await press('Import');
    const input = dialog().querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(['a'], 'skill.zip')] } });
    submit('Import it');
    await waitFor(() => expect(body).toBeInstanceOf(FormData));
    expect((body as FormData).get('call')).toBe('{"input":{}}');
    expect(((body as FormData).get('file:zip') as File).name).toBe('skill.zip');
  });

  it('goes where the answer says', async () => {
    const { router } = showSettings(actions({ id: 'link', label: 'Link' }), {
      [post('link')]: () => json({ goTo: { page: 'mailbox', of: 'm_41' } }),
      'GET /api/settings/mail/account/pages/mailbox': () => json(page()),
    });
    await press('Link');
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings/apps/mail/mailbox'));
    expect(router.state.location.search).toBe('?of=m_41');
  });
});
