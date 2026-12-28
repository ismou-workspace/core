import type { Adapter, AdapterFactory, AdapterPayload } from 'oidc-provider';
import type { OidcRecordRepository } from './oidc-record.repository';

/** Read-only client store: OIDC clients are the enrolled apps. */
export type ClientMetadataLookup = (clientId: string) => AdapterPayload | undefined;

export interface OidcAdapterFactoryOptions {
  records: OidcRecordRepository;
  findClient: ClientMetadataLookup;
}

function createClientAdapter(findClient: ClientMetadataLookup): Adapter {
  const readOnly = async () => {
    throw new Error('Clients are managed through enrollment, not through oidc-provider.');
  };
  return {
    find: async (clientId) => findClient(clientId),
    findByUid: async () => undefined,
    findByUserCode: async () => undefined,
    upsert: readOnly,
    consume: readOnly,
    destroy: readOnly,
    revokeByGrantId: readOnly,
  };
}

function createRecordAdapter(model: string, records: OidcRecordRepository): Adapter {
  return {
    // oidc-provider gives lifetimes in seconds.
    upsert: async (id, payload, expiresInSeconds) =>
      records.replace(model, id, payload, expiresInSeconds ? expiresInSeconds * 1000 : undefined),
    find: async (id) => records.find(model, id),
    findByUid: async (uid) => records.findByUid(model, uid),
    findByUserCode: async (userCode) => records.findByUserCode(model, userCode),
    consume: async (id) => records.consume(model, id),
    destroy: async (id) => records.delete(model, id),
    revokeByGrantId: async (grantId) => records.deleteByGrantId(grantId),
  };
}

/** `oidc-provider` storage adapter backed by Drizzle. */
export function createOidcAdapterFactory({
  records,
  findClient,
}: OidcAdapterFactoryOptions): AdapterFactory {
  return (model) =>
    model === 'Client' ? createClientAdapter(findClient) : createRecordAdapter(model, records);
}
