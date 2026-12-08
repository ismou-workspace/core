import { CORE_WEB_API_PATHS } from '@ismou-workspace/core-contracts';
import { stubFetch } from '@ismou-workspace/web-kit/testing';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CORE_WEB_PATHS } from '../../../src/app.paths';
import { MEMBER, signedIn } from '../../support/fixtures';
import { renderRoute } from '../../support/render-route';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('AppearancePage', () => {
  it('switches the language, and the page with it', async () => {
    const fetchMock = stubFetch({
      ...signedIn(MEMBER),
      [`PATCH ${CORE_WEB_API_PATHS.currentAccountPreferences}`]: () =>
        Response.json({ locale: 'fr' }),
    });
    renderRoute(CORE_WEB_PATHS.appearance);

    fireEvent.click(await screen.findByRole('radio', { name: 'Français' }));

    expect(await screen.findByRole('heading', { name: 'Apparence' })).toBeDefined();
    const patch = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH');
    expect(JSON.parse(String(patch?.[1]?.body))).toEqual({ locale: 'fr' });
    expect(document.documentElement.lang).toBe('fr');
  });
});
