import { act, cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, showSettings } from '../../support/settings';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const custom = {
  block: 'custom',
  id: 'vault',
  path: 'http://pass.test/settings/frame',
  title: 'Pass settings',
  fallback: { label: 'Open Pass settings', path: 'http://pass.test/settings' },
};

const envelope = { channel: 'ismou-settings', version: 1 };

async function frame() {
  const element = await screen.findByTitle<HTMLIFrameElement>('Pass settings');
  const posted = vi.spyOn(element.contentWindow as Window, 'postMessage');
  const say = (data: object, origin = 'http://pass.test', source = element.contentWindow) =>
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', { data: { ...envelope, ...data }, origin, source }),
      );
    });
  return { element, posted, say };
}

describe('a framed page', () => {
  it('is greeted, followed in height and kept in the address', async () => {
    const { router } = showSettings(page(custom), {}, '/settings/apps/mail?frame=phone');
    const { element, posted, say } = await frame();
    expect(element.getAttribute('sandbox')).toContain('allow-scripts');
    say({ type: 'ready' }, 'http://evil.test');
    say({ type: 'ready' }, 'http://pass.test', window);
    expect(posted).not.toHaveBeenCalled();
    say({ type: 'ready' });
    expect(posted).toHaveBeenCalledWith(
      { ...envelope, type: 'hello', page: 'phone' },
      'http://pass.test',
    );
    say({ type: 'height', height: 640 });
    expect(element.style.height).toBe('640px');
    say({ type: 'page', page: 'extension' });
    await waitFor(() => expect(router.state.location.search).toBe('?frame=extension'));
    say({ type: 'dialog', open: true });
    expect(document.querySelector('[data-veil]')).not.toBeNull();
  });

  it('falls back to a link when it never speaks', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    showSettings(page(custom));
    await screen.findByTitle('Pass settings');
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(screen.getByRole('link', { name: 'Open Pass settings' })).toBeDefined();
    vi.useRealTimers();
  });
});
