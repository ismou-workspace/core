import { randomUUID } from 'node:crypto';
import {
  CORE_PAGE_PATHS,
  type CreatedInvitation,
  INVITATION_PARAM,
  type Invitation,
  type InvitationInput,
  InvitationInputSchema,
  type InvitationList,
  type RegistrationPolicy,
  type SignUpSetting,
} from '@ismou-workspace/core-contracts';
import { randomToken, sha256 } from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import type { RecordActivity } from '../activity/activity-log.service';
import type { InstanceSettingRepository } from '../settings/instance-setting.repository';
import type { InvitationRecord, InvitationRepository } from './invitation.repository';

const DAY_MS = 24 * 60 * 60 * 1000;

/** How long used and expired invitations stay listed, as a record of who came in how. */
const SETTLED_RETENTION_MS = 30 * DAY_MS;

/** What a registration the sign-up rules admit does once its account exists. */
export interface Admission {
  /** The invitation it uses, if any. */
  invitationId: string | undefined;
  /** Uses the invitation up: called right after the account is created, in the same tick. */
  commit(accountId: string): void;
}

export interface SignUpServiceOptions {
  settings: InstanceSettingRepository;
  invitations: InvitationRepository;
  /** How many accounts there are: none means the platform is being set up. */
  countAccounts: () => number;
  coreUrl: string;
  recordActivity: RecordActivity;
  now?: () => Date;
}

/**
 * Who may create an account: the first one (setting up the platform), anyone while an
 * administrator opened sign-up, otherwise only with an invitation. An invitation is a random
 * token kept hashed, used once, revocable, valid for days, maybe for one address only.
 */
export function createSignUpService({
  settings,
  invitations,
  countAccounts,
  coreUrl,
  recordActivity,
  now = () => new Date(),
}: SignUpServiceOptions) {
  const closed = (message: string) => new HTTPException(403, { message });

  const invitationOf = (record: InvitationRecord, at: Date): Invitation => ({
    id: record.id,
    email: record.email,
    name: record.name,
    state: record.usedAt ? 'used' : record.expiresAt <= at ? 'expired' : 'pending',
    createdAt: record.createdAt.toISOString(),
    expiresAt: record.expiresAt.toISOString(),
    createdBy: record.createdBy,
    usedAt: record.usedAt?.toISOString() ?? null,
    usedBy: record.usedBy,
  });

  const usableInvitation = (token: string | undefined) =>
    token ? invitations.findUsable(sha256(token), now()) : undefined;

  return {
    /** What the sign-up page offers, and the invitation of `token` while it is valid. */
    policy(token: string | undefined): RegistrationPolicy {
      const invitation = usableInvitation(token);
      return {
        mode: countAccounts() === 0 ? 'setup' : settings.signUpOpen() ? 'open' : 'invitation',
        invitation: invitation
          ? { email: invitation.email, name: invitation.name, invitedBy: invitation.invitedBy }
          : null,
        invitationRefused: token !== undefined && !invitation,
      };
    },

    /**
     * Whether an account of `email` may be created now (a 403 saying why otherwise). Runs with
     * no await between it and the account's creation: nothing can use the same invitation in
     * between.
     */
    admit({ email, invitation: token }: { email: string; invitation?: string }): Admission {
      const nothingToUse: Admission = { invitationId: undefined, commit: () => {} };
      if (countAccounts() === 0 || settings.signUpOpen()) return nothingToUse;
      if (!token) throw closed('Sign-up is closed: ask an administrator for an invitation.');
      const invitation = usableInvitation(token);
      if (!invitation) throw closed('This invitation was used, revoked or has expired.');
      if (invitation.email !== null && invitation.email !== email) {
        throw closed('This invitation is for another address.');
      }
      return {
        invitationId: invitation.id,
        commit: (accountId) => {
          if (!invitations.consume(invitation.id, accountId, now())) {
            throw new Error(`Invitation ${invitation.id} could not be used up.`);
          }
        },
      };
    },

    setting(): SignUpSetting {
      return { open: settings.signUpOpen() };
    },

    setOpen(open: boolean, changedBy: string): SignUpSetting {
      if (open !== settings.signUpOpen()) {
        settings.setSignUpOpen(open, changedBy);
        recordActivity({
          action: 'admin:sign-up-updated',
          accountId: changedBy,
          details: { open },
        });
      }
      return { open };
    },

    /** Newest first; those used or expired for a month are forgotten. */
    list(): InvitationList {
      const at = now();
      invitations.deleteSettledBefore(new Date(at.getTime() - SETTLED_RETENTION_MS));
      return { invitations: invitations.list().map((record) => invitationOf(record, at)) };
    },

    /** A new invitation, and its link: its token is never shown again. */
    create(input: InvitationInput, createdBy: string): CreatedInvitation {
      const { email, name, expiresInDays } = InvitationInputSchema.parse(input);
      const token = randomToken();
      const createdAt = now();
      const id = randomUUID();
      invitations.create({
        id,
        tokenHash: sha256(token),
        email: email ?? null,
        name: name ?? null,
        createdBy,
        createdAt,
        expiresAt: new Date(createdAt.getTime() + expiresInDays * DAY_MS),
      });
      recordActivity({
        action: 'admin:invitation-created',
        accountId: createdBy,
        details: { invitationId: id, email: email ?? null, expiresInDays },
      });
      const url = new URL(CORE_PAGE_PATHS.register, coreUrl);
      url.searchParams.set(INVITATION_PARAM, token);
      const record = invitations.find(id);
      if (!record) throw new Error(`Invitation ${id} was not stored.`);
      return { invitation: invitationOf(record, createdAt), url: url.href };
    },

    /** Revokes an unused invitation: its link stops working. */
    revoke(id: string, revokedBy: string) {
      const record = invitations.find(id);
      if (!record) throw new HTTPException(404, { message: 'No such invitation.' });
      if (!invitations.deleteUnused(id)) {
        throw new HTTPException(409, {
          message: 'This invitation was used: it stays as a record.',
        });
      }
      recordActivity({
        action: 'admin:invitation-revoked',
        accountId: revokedBy,
        details: { invitationId: id, email: record.email },
      });
    },
  };
}

export type SignUpService = ReturnType<typeof createSignUpService>;
