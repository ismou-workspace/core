import { cleanup, renderHook, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  SettingsHeadContext,
  useSettingsHead,
} from '../../../src/settings/features/layout/settings-head';
import { page, section, showSettings } from '../../support/settings';

afterEach(() => {
  cleanup();
});

describe("a page's head", () => {
  it("is the app's page: its name, its trail, and its light, in place of the places", async () => {
    showSettings(page(section()), {}, '/settings/apps/mail');
    const header = (await screen.findByRole('heading', { name: 'Settings' })).closest('header');
    expect(header).not.toBeNull();
    // The trail names the place the page is in, and goes back to it.
    const path = within(header as HTMLElement).getByRole('navigation', { name: 'Path' });
    expect(within(path).getByRole('button', { name: 'Apps' })).toBeDefined();
    // The places are not drawn beside the head.
    expect(screen.queryByRole('button', { name: 'Sources' })).toBeNull();
    // The light is the app's tint, from the top of the page.
    expect(document.querySelector('main')?.getAttribute('data-tint')).toBe('blue');
  });
});

describe('the head a page sets', () => {
  it('is set while the page is shown, its back kept apart, and cleared when it leaves', () => {
    const store = {
      set: vi.fn(),
      back: { current: undefined as (() => void) | undefined },
    };
    const back = vi.fn();
    const { rerender, unmount } = renderHook(({ input }) => useSettingsHead(input), {
      initialProps: {
        input: { title: 'Mail', trail: 'apps' as const, tint: 'blue' as const, back },
      },
      wrapper: ({ children }) => (
        <SettingsHeadContext.Provider value={store}>{children}</SettingsHeadContext.Provider>
      ),
    });
    expect(store.set).toHaveBeenLastCalledWith({ title: 'Mail', trail: 'apps', tint: 'blue' });
    expect(store.back.current).toBe(back);
    // A new back function on each render sets nothing again: only the head's words do.
    const calls = store.set.mock.calls.length;
    rerender({
      input: { title: 'Mail', trail: 'apps' as const, tint: 'blue' as const, back: vi.fn() },
    });
    expect(store.set.mock.calls.length).toBe(calls);
    unmount();
    expect(store.set).toHaveBeenLastCalledWith(null);
  });

  it('sets nothing for a place of its own (null)', () => {
    const store = { set: vi.fn(), back: { current: undefined as (() => void) | undefined } };
    renderHook(() => useSettingsHead(null), {
      wrapper: ({ children }) => (
        <SettingsHeadContext.Provider value={store}>{children}</SettingsHeadContext.Provider>
      ),
    });
    expect(store.set).not.toHaveBeenCalled();
  });
});
