import { stubFetch } from '@ismou-workspace/web-kit/testing';
import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MEMBER, signedIn } from '../support/fixtures';
import { renderRoute } from '../support/render-route';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('an address nothing answers to', () => {
  it('shows the page not found inside the signed-in frame', async () => {
    stubFetch({ ...signedIn(MEMBER) });
    renderRoute('/no/such/page');

    expect(await screen.findByText('Page not found')).toBeDefined();
    expect(screen.getByText('The link may be out of date or incomplete.')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Go back' })).toBeDefined();
    // The frame's own page, with its account: not a bare page of its own.
    expect(document.querySelector('[data-page]')).not.toBeNull();
  });
});
