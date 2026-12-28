import {
  coveredPermissions,
  type DeclarablePermission,
  type DelegablePermission,
  expandPermissions,
  formatScope,
  isDelegablePermission,
  isTypePermission,
  OFFLINE_ACCESS_SCOPE,
  OPENID_SCOPE,
  parseScope,
  parseTypePermission,
} from '@ismou-workspace/contracts';
import type { ConsentRequest } from '@ismou-workspace/core-contracts';
import { HTTPException } from 'hono/http-exception';
import type Provider from 'oidc-provider';
import type { Interaction, InteractionResults } from 'oidc-provider';
import { type AccountService, holdsPermission } from '../accounts/account.service';
import type { RecordActivity } from '../activity/activity-log.service';
import type { RegisteredApp } from '../apps/app.repository';
import type { AppService } from '../apps/app.service';
import type { AppConsentRepository } from '../consents/app-consent.repository';
import type { EntityTypeService } from '../entity-types/entity-type.service';
import type { NativeClientService } from '../native-clients/native-client.service';
import { deviceNameOf } from '../sessions/device-name';
import type { NativeDeviceRepository } from '../sessions/native-device.repository';

export interface InteractionServiceOptions {
  provider: Provider;
  /** The resource server every permission is a scope of (`coreApiResource`). */
  apiResource: string;
  accountService: Pick<AccountService, 'getWithPermissions'>;
  appService: Pick<AppService, 'find'>;
  nativeClients: Pick<NativeClientService, 'find'>;
  entityTypes: Pick<EntityTypeService, 'list'>;
  consents: AppConsentRepository;
  /** The devices native clients are signed in on: one a grant. */
  devices: Pick<NativeDeviceRepository, 'save'>;
  /** Writes to the activity log (never throws). */
  recordActivity: RecordActivity;
}

/** How an interaction goes on: it is over, or the account must consent first. */
export type InteractionOutcome =
  | { kind: 'finished'; result: InteractionResults }
  | { kind: 'consent-required' };

/** The client asking: an enrolled app, or a native client (an app installed on a device). */
interface AskingClient {
  /** What the consent screen shows of it. */
  summary: ConsentRequest['app'];
  /** The most it may ever ask for: its manifest's permissions (`*:read` covers each type's). */
  permissions: readonly DeclarablePermission[];
  /** The types it provides (an app only): its permissions also let it store entities. */
  provides: string[];
  /**
   * The enrolled apps whose own API it calls (a native client's manifest `apps`): allowing it
   * allows them too (native sessions).
   */
  apps: RegisteredApp[];
}

/** An app a native client calls, and what it receives once allowed. */
interface CalledApp {
  registered: RegisteredApp;
  permissions: DelegablePermission[];
  newPermissions: DelegablePermission[];
}

const NOT_ENROLLED: InteractionResults = {
  error: 'access_denied',
  error_description: 'This app is not enrolled.',
};

/**
 * Resolves the authorization interactions of a signed-in account (see "Consent" in
 * docs/architecture/authentication.md). The client receives `requested ∩ its manifest's
 * permissions ∩ the account's`, once the account consented to all of it; consent is asked only
 * for what it never allowed this client.
 */
export function createInteractionService({
  provider,
  apiResource,
  accountService,
  appService,
  nativeClients,
  entityTypes,
  consents,
  devices,
  recordActivity,
}: InteractionServiceOptions) {
  function clientOf(interaction: Interaction): AskingClient | undefined {
    const clientId = String(interaction.params.client_id);
    const registered = appService.find(clientId);
    if (registered) {
      const { app, manifest } = registered;
      return {
        summary: {
          kind: 'app',
          id: app.id,
          name: app.name,
          description: app.description,
          url: app.url,
          iconUrl: app.iconUrl,
        },
        permissions: manifest.permissions,
        provides: Object.keys(manifest.provides),
        apps: [],
      };
    }
    const native = nativeClients.find(clientId);
    if (!native) return undefined;
    const { client } = native;
    return {
      summary: {
        kind: 'native',
        id: client.id,
        name: client.name,
        description: client.description,
        device: null,
      },
      permissions: client.permissions,
      provides: [],
      apps: (native.manifest.apps ?? []).flatMap((appId) => {
        const called = appService.find(appId);
        return called ? [called] : [];
      }),
    };
  }

  /** What the device is called: as the native client says, or else after its browser. */
  function deviceOf(interaction: Interaction, userAgent: string): string | null {
    const { device } = interaction.params;
    if (typeof device === 'string' && device.trim()) return device.trim();
    const { browser, system } = deviceNameOf(userAgent);
    return [browser, system].filter(Boolean).join(' · ') || null;
  }

  /** The permissions asked for (the OpenID scopes aside). */
  function requestedScope(interaction: Interaction): string[] {
    const { scope } = interaction.params;
    return parseScope(typeof scope === 'string' ? scope : undefined);
  }

  /** Whether the client asks to keep its refresh token past the browser session. */
  function requestsOfflineAccess(interaction: Interaction): boolean {
    const { scope } = interaction.params;
    return typeof scope === 'string' && scope.split(' ').includes(OFFLINE_ACCESS_SCOPE);
  }

  /** What the client receives if the account allows it. */
  function effectivePermissions(
    interaction: Interaction,
    client: AskingClient,
    accountId: string,
  ): DelegablePermission[] {
    const current = accountService.getWithPermissions(accountId);
    // A pushed request holds concrete permissions only: `*:read` was expanded (`oidc.provider.ts`).
    return coveredPermissions(
      requestedScope(interaction).filter(isDelegablePermission),
      client.permissions,
    ).filter((permission) => holdsPermission(current, permission));
  }

  function newPermissionsOf(
    accountId: string,
    clientId: string,
    permissions: readonly DelegablePermission[],
  ) {
    const consented = consents.findPermissions(accountId, clientId);
    return permissions.filter((permission) => !consented.includes(permission));
  }

  /**
   * What each app the client calls receives, as its own sign-in would give it: what it may ask
   * for (`*:read` expanded against the types enrolled now) that the account holds.
   */
  function calledAppsOf(client: AskingClient, accountId: string): CalledApp[] {
    if (!client.apps.length) return [];
    const current = accountService.getWithPermissions(accountId);
    const types = entityTypes.list();
    return client.apps.map((registered) => {
      const permissions = expandPermissions(registered.manifest.permissions, types).filter(
        (permission) => holdsPermission(current, permission),
      );
      return {
        registered,
        permissions,
        newPermissions: newPermissionsOf(accountId, registered.app.id, permissions),
      };
    });
  }

  /**
   * Signs the account in and grants the client its effective permissions, refusing the rest. A
   * native client asking for `offline_access` keeps its refresh token past the browser session
   * (no app may ask for it: its client `scope` doesn't hold it).
   */
  async function grant(
    interaction: Interaction,
    client: AskingClient,
    accountId: string,
    permissions: readonly DelegablePermission[],
    userAgent: string,
  ): Promise<InteractionResults> {
    const clientId = String(interaction.params.client_id);
    const existing = interaction.grantId
      ? await provider.Grant.find(interaction.grantId)
      : undefined;
    const grant =
      existing?.accountId === accountId && existing.clientId === clientId
        ? existing
        : new provider.Grant({ accountId, clientId });
    const requested = requestedScope(interaction);
    grant.addOIDCScope(
      client.summary.kind === 'native' && requestsOfflineAccess(interaction)
        ? formatScope([OPENID_SCOPE, OFFLINE_ACCESS_SCOPE])
        : OPENID_SCOPE,
    );
    if (permissions.length) grant.addResourceScope(apiResource, [...permissions]);
    const rejected = requested.filter(
      (permission) => !(permissions as readonly string[]).includes(permission),
    );
    // Recording refusals too, so oidc-provider does not prompt again for them.
    if (rejected.length) grant.rejectResourceScope(apiResource, rejected);
    const grantId = await grant.save();
    if (client.summary.kind === 'native') {
      devices.save({
        grantId,
        accountId,
        clientId,
        name: deviceOf(interaction, userAgent) ?? client.summary.name,
      });
    }
    return { login: { accountId }, consent: { grantId } };
  }

  /** The merged definitions of the types `permissions` name: the consent screen's labels. */
  function typesOf(permissions: readonly DelegablePermission[]) {
    const named = new Set(
      permissions
        .filter(isTypePermission)
        .map((permission) => parseTypePermission(permission).type),
    );
    return entityTypes.list().filter((type) => named.has(type.id));
  }

  function getConsentable(interaction: Interaction, accountId: string) {
    const client = clientOf(interaction);
    if (!client) throw new HTTPException(404, { message: 'This app is not enrolled.' });
    const permissions = effectivePermissions(interaction, client, accountId);
    return { client, permissions, apps: calledAppsOf(client, accountId) };
  }

  return {
    /**
     * Ends an app's interaction at once when the account already allowed everything: the client
     * and each app it calls.
     */
    async resolve(
      interaction: Interaction,
      accountId: string,
      userAgent: string,
    ): Promise<InteractionOutcome> {
      const client = clientOf(interaction);
      if (!client) return { kind: 'finished', result: NOT_ENROLLED };
      const permissions = effectivePermissions(interaction, client, accountId);
      // A native client is public (RFC 8252 §8.6): anyone can pose as it, so the person confirms
      // every sign-in.
      if (
        client.summary.kind === 'native' ||
        newPermissionsOf(accountId, client.summary.id, permissions).length > 0 ||
        calledAppsOf(client, accountId).some(({ newPermissions }) => newPermissions.length > 0)
      ) {
        return { kind: 'consent-required' };
      }
      return {
        kind: 'finished',
        result: await grant(interaction, client, accountId, permissions, userAgent),
      };
    },

    /** What the consent screen shows. */
    consentRequest(interaction: Interaction, accountId: string, userAgent: string): ConsentRequest {
      const { client, permissions, apps } = getConsentable(interaction, accountId);
      return {
        app:
          client.summary.kind === 'native'
            ? { ...client.summary, device: deviceOf(interaction, userAgent) }
            : client.summary,
        account: accountService.getWithPermissions(accountId).account,
        permissions,
        newPermissions: newPermissionsOf(accountId, client.summary.id, permissions),
        types: typesOf([...permissions, ...apps.flatMap((called) => called.permissions)]),
        provides: client.provides,
        apps: apps.map(({ registered: { app }, permissions, newPermissions }) => ({
          id: app.id,
          name: app.name,
          description: app.description,
          iconUrl: app.iconUrl,
          permissions,
          newPermissions,
        })),
      };
    },

    /**
     * The account allows every permission asked, the client's and those of the apps it calls: it
     * is not asked again for them.
     */
    async allow(
      interaction: Interaction,
      accountId: string,
      userAgent: string,
    ): Promise<InteractionResults> {
      const { client, permissions, apps } = getConsentable(interaction, accountId);
      const allowed = [
        { appId: client.summary.id, permissions },
        ...apps.map((called) => ({
          appId: called.registered.app.id,
          permissions: called.permissions,
        })),
      ];
      for (const consent of allowed) {
        consents.add(accountId, consent.appId, consent.permissions);
        recordActivity({
          action: 'app:consented',
          accountId,
          appId: consent.appId,
          details: { permissions: consent.permissions },
        });
      }
      return grant(interaction, client, accountId, permissions, userAgent);
    },

    /** The account refuses, for the client and the apps it calls alike: `access_denied`. */
    deny(interaction: Interaction, accountId: string): InteractionResults {
      const client = clientOf(interaction);
      if (client) {
        recordActivity({ action: 'app:consent-denied', accountId, appId: client.summary.id });
      }
      return {
        error: 'access_denied',
        error_description: 'The account did not allow this app.',
      };
    },
  };
}

export type InteractionService = ReturnType<typeof createInteractionService>;
