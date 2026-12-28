import type { EnrolledApp } from '@ismou-workspace/core-contracts';
import { HTTPException } from 'hono/http-exception';
import { describe, expect, it } from 'vitest';
import {
  createEntityActionService,
  type EntityActionServiceOptions,
} from '../../../src/modules/entities/entity-action.service';
import { NOTE_TYPE } from '../../support/test-types';

/** A type whose server action changes the entity. */
const TYPE = {
  ...NOTE_TYPE,
  actions: { respond: { permission: 'write', target: 'server' as const } },
};

const ref = { providerId: 'notes', ownerId: 'ada', id: 'one' };
const request = { kind: 'rich', appId: undefined, accept: undefined };

/** The service with the owner allowing the handling app `allowed`, noting what it grants. */
function serviceAllowing(allowed: string[]) {
  const granted: string[][] = [];
  const handler = {
    id: 'mail',
    name: 'Mail',
    url: 'http://mail.test',
    handles: { [TYPE.id]: { respond: ['rich'] } },
  } as unknown as EnrolledApp;
  const service = createEntityActionService({
    entityTypes: { byId: () => new Map([[TYPE.id, TYPE]]) } as never,
    appService: { list: () => [handler] },
    access: {
      getProvider: () => ({ id: 'notes' }),
      requireOwnerConsent: () => {},
      ownerAllows: (_owner: string, _app: string, scope: string) => allowed.includes(scope),
      failure: (_app: unknown, error: unknown) => error,
    } as never,
    grants: {
      issue: async ({ permissions }: { permissions: string[] }) => {
        granted.push(permissions);
        return { accessToken: 'token', expiresAt: new Date() };
      },
    } as unknown as EntityActionServiceOptions['grants'],
    signer: { sign: async () => 'signed' },
    gateway: { raw: async () => new Response('done') },
  });
  const run = () =>
    service.run({ kind: 'provider', appId: 'notes' }, TYPE.id, ref, 'respond', undefined, request);
  return { run, granted };
}

describe('the grant of a server action', () => {
  it('holds the action’s permission and what it builds on, nothing wider', async () => {
    const { run, granted } = serviceAllowing([
      'notes.note:read',
      'notes.note:write',
      'notes.note:share',
    ]);

    await run();

    expect(granted).toEqual([['notes.note:read', 'notes.note:write']]);
  });

  it('needs the owner to allow the handling app all of it', async () => {
    const { run, granted } = serviceAllowing(['notes.note:write']);

    await expect(run()).rejects.toThrow(HTTPException);
    await expect(run()).rejects.toThrow('notes.note:read');
    expect(granted).toEqual([]);
  });
});
