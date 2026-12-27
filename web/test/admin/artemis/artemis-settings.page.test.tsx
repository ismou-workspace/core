import { stubFetch } from '@ismou-workspace/web-kit/testing';
import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CORE_WEB_PATHS } from '../../../src/app.paths';
import { ADMINISTRATOR, MEMBER, signedIn } from '../../support/fixtures';
import { renderRoute } from '../../support/render-route';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Settings › Artemis', () => {
  it('lets those managing the apps set up its providers', async () => {
    stubFetch(signedIn(ADMINISTRATOR));
    renderRoute(CORE_WEB_PATHS.artemisSettings);

    expect(await screen.findByRole('heading', { name: 'Providers' })).toBeDefined();
    expect(screen.getByRole('link', { name: 'Artemis' }).getAttribute('aria-current')).toBe('page');
  });

  it('is kept from anyone else', async () => {
    stubFetch(signedIn(MEMBER));
    renderRoute(CORE_WEB_PATHS.artemisSettings);

    expect(await screen.findByText(/Only those who manage applications set up/)).toBeDefined();
    expect(screen.queryByRole('heading', { name: 'Providers' })).toBeNull();
  });
});
