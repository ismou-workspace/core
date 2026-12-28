import { stubFetch } from '@ismou-workspace/web-kit/testing';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { matchRoutes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CORE_WEB_PATHS } from '../src/app.paths';
import { barRoutes } from '../src/bar.router';
import { barRoutesStubs, frame, renderBar } from './support/bar';
import { SIGNED_OUT } from './support/sign-in';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the bar’s bundle', () => {
  it('routes the bar and where its sign-in ends, nothing else', () => {
    expect(matchRoutes(barRoutes, CORE_WEB_PATHS.bar)).not.toBeNull();
    expect(matchRoutes(barRoutes, CORE_WEB_PATHS.barSignedIn)).not.toBeNull();
    for (const path of [CORE_WEB_PATHS.signIn, CORE_WEB_PATHS.settings, CORE_WEB_PATHS.consent]) {
      expect(matchRoutes(barRoutes, path)).toBeNull();
    }
  });

  it('signs in by popup when framed and signed out', async () => {
    const host = frame();
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    stubFetch(SIGNED_OUT);
    renderBar();

    await screen.findByText('Sign in to search and ask Artemis');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(open).toHaveBeenCalledWith(
      `${window.location.origin}/sign-in?return_to=%2Fbar%2Fsigned-in`,
      'ismou-sign-in',
      expect.stringContaining('popup'),
    );
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(host.posted().map((message) => message.type)).toEqual(['ready', 'close']);
    host.restore();
  });

  it('closes the sign-in window once signed in', () => {
    const close = vi.spyOn(window, 'close').mockImplementation(() => {});
    stubFetch({});
    renderBar(CORE_WEB_PATHS.barSignedIn);

    return waitFor(() => expect(close).toHaveBeenCalled());
  });

  it('draws the bar for a signed-in account, with what a link brought', async () => {
    stubFetch(barRoutesStubs());
    renderBar(`${CORE_WEB_PATHS.bar}?q=budget`);

    expect(await screen.findByDisplayValue('budget')).toBeDefined();
  });
});
