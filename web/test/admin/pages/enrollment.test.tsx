import { type AppManifest, ENROLL_PARAM } from '@ismou-workspace/contracts';
import {
  CORE_WEB_API_PATHS,
  type EnrolledApp,
  type EnrollmentReview,
} from '@ismou-workspace/core-contracts';
import { type StubbedRoutes, stubFetch } from '@ismou-workspace/web-kit/testing';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CORE_WEB_PATHS } from '../../../src/app.paths';
import { ADMINISTRATOR, EVENT_TYPE, FILE_TYPE, MEMBER, signedIn } from '../../support/fixtures';
import { renderRoute } from '../../support/render-route';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const MANIFEST: AppManifest = {
  id: 'contacts',
  name: 'Contacts',
  description: 'Your address book.',
  permissions: ['account:read', 'calendar.event:read', 'calendar.event:write'],
  types: [EVENT_TYPE],
  url: 'http://contacts.test',
  provides: { 'calendar.event': { operations: ['list', 'read', 'delete-occurrence'] } },
  jwks: {
    keys: [{ kty: 'EC', crv: 'P-256', x: 'x', y: 'y', kid: 'key', alg: 'ES256', use: 'sig' }],
  },
};

const REVIEW: EnrollmentReview = {
  manifest: MANIFEST,
  warnings: ['insecure_transport', 'replaces_enrolled_app'],
};

const ENROLLED: EnrolledApp = {
  id: 'contacts',
  name: 'Contacts',
  description: 'Your address book.',
  url: 'http://contacts.test',
  permissions: MANIFEST.permissions,
  types: MANIFEST.types,
  provides: MANIFEST.provides,
  iconUrl: 'http://contacts.test/.well-known/ismou/icon.svg',
  kinds: {},
  handles: {},
  listed: true,
  assistant: null,
  providers: {},
  enrolledAt: '2026-12-02T10:00:00.000Z',
  pendingUpdate: null,
};

const adminRoutes = (extra: StubbedRoutes = {}): StubbedRoutes => ({
  ...signedIn(ADMINISTRATOR),
  [`GET ${CORE_WEB_API_PATHS.apps}`]: () => Response.json({ apps: [] }),
  ...extra,
});

async function pasteManifest(text: string) {
  fireEvent.click(await screen.findByRole('button', { name: 'Enroll an application' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Paste its manifest instead' }));
  fireEvent.change(await screen.findByRole('textbox', { name: 'Manifest' }), {
    target: { value: text },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Review' }));
}

describe('enrollment (the floating button of the applications page)', () => {
  it('reviews the app at the address given: the core reads its manifest', async () => {
    const fetchMock = stubFetch(
      adminRoutes({
        [`POST ${CORE_WEB_API_PATHS.enrollmentReviews}`]: () => Response.json(REVIEW),
      }),
    );
    renderRoute(CORE_WEB_PATHS.apps);

    fireEvent.click(await screen.findByRole('button', { name: 'Enroll an application' }));
    fireEvent.change(await screen.findByRole('textbox', { name: 'Address' }), {
      target: { value: 'http://contacts.test' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));

    expect(await screen.findByText('Your address book.')).toBeDefined();
    const review = fetchMock.mock.calls.find(([url]) =>
      String(url).endsWith(CORE_WEB_API_PATHS.enrollmentReviews),
    );
    expect(JSON.parse(String(review?.[1]?.body))).toEqual({ url: 'http://contacts.test' });
  });

  it('opens the review of an app linking here with its URL', async () => {
    const fetchMock = stubFetch(
      adminRoutes({
        [`POST ${CORE_WEB_API_PATHS.enrollmentReviews}`]: () => Response.json(REVIEW),
      }),
    );
    renderRoute(
      `${CORE_WEB_PATHS.apps}?${new URLSearchParams({ [ENROLL_PARAM]: 'http://contacts.test' })}`,
    );

    expect(await screen.findByRole('button', { name: 'Enroll Contacts' })).toBeDefined();
    const review = fetchMock.mock.calls.find(([url]) =>
      String(url).endsWith(CORE_WEB_API_PATHS.enrollmentReviews),
    );
    expect(JSON.parse(String(review?.[1]?.body))).toEqual({ url: 'http://contacts.test' });
  });

  it('reviews the pasted manifest: permissions, entity types, what it provides, warnings', async () => {
    const fetchMock = stubFetch(
      adminRoutes({
        [`POST ${CORE_WEB_API_PATHS.enrollmentReviews}`]: () => Response.json(REVIEW),
      }),
    );
    renderRoute(CORE_WEB_PATHS.apps);

    await pasteManifest(JSON.stringify(MANIFEST, null, 2));

    expect(await screen.findByText('Your address book.')).toBeDefined();
    const permissions = screen.getByRole('region', { name: 'It will be able to' });
    expect(within(permissions).getByRole('heading', { name: 'Profile' })).toBeDefined();
    expect(within(permissions).getByText('View profile')).toBeDefined();
    expect(within(permissions).getByRole('heading', { name: 'Events' })).toBeDefined();
    expect(within(permissions).getByText('Edit events')).toBeDefined();
    const types = screen.getByRole('region', { name: 'Entity types' });
    expect(within(types).getByText('Event')).toBeDefined();
    expect(within(types).getByText('calendar.event')).toBeDefined();
    expect(within(types).getByText('version 2')).toBeDefined();
    const provides = screen.getByRole('region', { name: 'It will provide' });
    expect(within(provides).getByRole('heading', { name: 'Events' })).toBeDefined();
    expect(within(provides).getByText('List events')).toBeDefined();
    expect(within(provides).getByText('Delete one occurrence')).toBeDefined();
    expect(screen.getByText('Unencrypted connection')).toBeDefined();
    expect(screen.getByText('Already enrolled')).toBeDefined();
    const review = fetchMock.mock.calls.find(([url]) =>
      String(url).endsWith(CORE_WEB_API_PATHS.enrollmentReviews),
    );
    expect(JSON.parse(String(review?.[1]?.body))).toEqual({ manifest: MANIFEST });
  });

  it('shows what the app would handle for other apps, out of the app switcher', async () => {
    const office: AppManifest = {
      id: 'office',
      name: 'Office',
      permissions: ['account:read', 'drive.item:read'],
      types: [FILE_TYPE],
      listed: false,
      kinds: {
        'drive.item': [
          { kind: 'spreadsheet', icon: '/icons/sheet.svg', template: '/templates/sheet.xlsx' },
        ],
      },
      handles: { 'drive.item': { preview: ['spreadsheet'] } },
      url: 'http://office.test',
      provides: {},
      jwks: MANIFEST.jwks,
    };
    stubFetch(
      adminRoutes({
        [`POST ${CORE_WEB_API_PATHS.enrollmentReviews}`]: () =>
          Response.json({ manifest: office, warnings: [] } satisfies EnrollmentReview),
      }),
    );
    renderRoute(CORE_WEB_PATHS.apps);

    await pasteManifest(JSON.stringify(office));

    const kinds = await screen.findByRole('region', { name: 'It will support' });
    expect(within(kinds).getByText('Spreadsheet')).toBeDefined();
    expect(within(kinds).getByText('template')).toBeDefined();
    const handles = screen.getByRole('region', { name: 'It will handle' });
    expect(within(handles).getByText('Preview with Office')).toBeDefined();
    expect(within(handles).getByText('Spreadsheet')).toBeDefined();
    expect(screen.getByText('Not in the app switcher')).toBeDefined();
  });

  it('keeps the pasted manifest when going back from the review', async () => {
    stubFetch(
      adminRoutes({
        [`POST ${CORE_WEB_API_PATHS.enrollmentReviews}`]: () => Response.json(REVIEW),
      }),
    );
    renderRoute(CORE_WEB_PATHS.apps);
    const pasted = JSON.stringify(MANIFEST);
    await pasteManifest(pasted);

    fireEvent.click(await screen.findByRole('button', { name: 'Back' }));

    const field = await screen.findByRole('textbox', { name: 'Manifest' });
    expect((field as HTMLTextAreaElement).value).toBe(pasted);
  });

  it('refuses what is not a manifest, without asking the core', async () => {
    const fetchMock = stubFetch(adminRoutes());
    renderRoute(CORE_WEB_PATHS.apps);

    await pasteManifest('{ "id": "contacts" }');

    expect(await screen.findByText('This is not an application manifest.')).toBeDefined();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
  });

  it('shows why the core refused to review it', async () => {
    stubFetch(
      adminRoutes({
        [`POST ${CORE_WEB_API_PATHS.enrollmentReviews}`]: () =>
          Response.json(
            { error: { message: 'This manifest is not the one the app serves.' } },
            { status: 422 },
          ),
      }),
    );
    renderRoute(CORE_WEB_PATHS.apps);

    await pasteManifest(JSON.stringify(MANIFEST));

    expect(await screen.findByText('This manifest is not the one the app serves.')).toBeDefined();
  });

  it('enrolls the app and closes', async () => {
    const fetchMock = stubFetch(
      adminRoutes({
        [`POST ${CORE_WEB_API_PATHS.enrollmentReviews}`]: () => Response.json(REVIEW),
        [`POST ${CORE_WEB_API_PATHS.apps}`]: () => Response.json(ENROLLED, { status: 201 }),
      }),
    );
    renderRoute(CORE_WEB_PATHS.apps);
    await pasteManifest(JSON.stringify(MANIFEST));

    fireEvent.click(await screen.findByRole('button', { name: 'Enroll Contacts' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const enrollment = fetchMock.mock.calls.find(
      ([url, init]) => init?.method === 'POST' && String(url).endsWith(CORE_WEB_API_PATHS.apps),
    );
    expect(JSON.parse(String(enrollment?.[1]?.body))).toEqual({ manifest: MANIFEST });
  });

  it('is reserved to holders of admin:apps:write', async () => {
    stubFetch({
      ...signedIn({
        ...MEMBER,
        permissions: [...MEMBER.permissions, 'admin:apps:read'],
      }),
      [`GET ${CORE_WEB_API_PATHS.apps}`]: () => Response.json({ apps: [] }),
    });
    renderRoute(CORE_WEB_PATHS.apps);

    expect(await screen.findByText('No applications yet')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Enroll an application' })).toBeNull();
  });
});

describe('enrollment of an assistant', () => {
  const ASSISTANT: AppManifest = {
    ...MANIFEST,
    id: 'helper',
    name: 'Helper',
    description: 'Answers questions.',
    url: 'http://helper.test',
    permissions: ['account:read', '*:read', '*:write'],
    types: [],
    provides: {},
    assistant: { embed: '/embed' },
  };

  it('says it offers itself as the assistant, and warns about its permissions on every type', async () => {
    stubFetch(
      adminRoutes({
        [`POST ${CORE_WEB_API_PATHS.enrollmentReviews}`]: () =>
          Response.json({
            manifest: ASSISTANT,
            warnings: ['any_type_permissions'],
          } satisfies EnrollmentReview),
      }),
    );
    renderRoute(CORE_WEB_PATHS.apps);

    await pasteManifest(JSON.stringify(ASSISTANT));

    expect(await screen.findByText('Answers questions.')).toBeDefined();
    expect(screen.getByText('Offers itself as the assistant in every app')).toBeDefined();
    expect(screen.getByText('/embed')).toBeDefined();
    expect(screen.getByText('Permissions on every type')).toBeDefined();
    const permissions = screen.getByRole('region', { name: 'It will be able to' });
    expect(within(permissions).getByRole('heading', { name: 'Every type' })).toBeDefined();
    expect(within(permissions).getByText('See entities of every type')).toBeDefined();
    expect(within(permissions).getByText('Change entities of every type')).toBeDefined();
  });
});
