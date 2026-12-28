import type { SecretBox } from '@ismou-workspace/server-kit';
import { eq } from 'drizzle-orm';
import type { CoreDatabase } from '../../database/core-database';
import { oidcSecrets } from './oidc-secret.entity';

/**
 * Keys of the authorization server, generated on first start and reused afterwards, sealed under
 * the core's key: a copy of the database alone gives none away.
 */
export function createOidcSecretRepository(database: CoreDatabase, secrets: SecretBox) {
  return {
    /** The stored secret; generated and stored on first use, or when the core's key changed. */
    findOrCreate<Value>(name: string, generate: () => Value): Value {
      const stored = database
        .select({ value: oidcSecrets.value })
        .from(oidcSecrets)
        .where(eq(oidcSecrets.name, name))
        .get();
      const opened = stored && secrets.open(stored.value);
      // Only this function writes secrets, so an opened value has the generated shape.
      if (opened !== undefined) return JSON.parse(opened) as Value;
      const value = generate();
      const sealed = secrets.seal(JSON.stringify(value));
      database
        .insert(oidcSecrets)
        .values({ name, value: sealed })
        .onConflictDoUpdate({ target: oidcSecrets.name, set: { value: sealed } })
        .run();
      return value;
    },
  };
}

export type OidcSecretRepository = ReturnType<typeof createOidcSecretRepository>;
