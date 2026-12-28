import { z } from 'zod';

/* Who may create an account on the core: the first one, everyone, or those invited. */

/**
 * Query parameter of the register page (`CORE_PAGE_PATHS.register`) and of
 * `CORE_WEB_API_PATHS.registrationPolicy`: the token of a sign-up invitation.
 */
export const INVITATION_PARAM = 'invitation';

/** The secret of an invitation link: random, shown once, kept only as its hash by the core. */
export const InvitationTokenSchema = z
  .string()
  .min(16)
  .max(200)
  .regex(/^[A-Za-z0-9_-]+$/);

/**
 * How an account is created now:
 * - `setup`: there is none yet, the one created administers the platform;
 * - `open`: anyone may sign up;
 * - `invitation`: only with an invitation an administrator gave.
 */
export const REGISTRATION_MODES = ['setup', 'open', 'invitation'] as const;

export const RegistrationModeSchema = z.enum(REGISTRATION_MODES);

export type RegistrationMode = z.infer<typeof RegistrationModeSchema>;

export const RegistrationPolicyQuerySchema = z.object({
  [INVITATION_PARAM]: z.string().max(200).optional(),
});

export type RegistrationPolicyQuery = z.infer<typeof RegistrationPolicyQuerySchema>;

export const RegistrationPolicySchema = z.object({
  mode: RegistrationModeSchema,
  /**
   * The invitation the query named, while it is valid (not used, revoked nor expired): the
   * address it is for and the first name it expects, when it says them, and who invites. `null`
   * without one, or when it isn't valid.
   */
  invitation: z
    .object({
      email: z.string().nullable(),
      name: z.string().nullable(),
      invitedBy: z.string().nullable(),
    })
    .nullable(),
  /** The query named an invitation that no longer works. */
  invitationRefused: z.boolean(),
});

export type RegistrationPolicy = z.infer<typeof RegistrationPolicySchema>;

/** Whether anyone may sign up (`false` by default: invitations only). */
export const SignUpSettingSchema = z.object({
  open: z.boolean(),
});

export type SignUpSetting = z.infer<typeof SignUpSettingSchema>;

/** How long an invitation stays valid, in days. */
export const INVITATION_LIFETIMES_DAYS = [1, 7, 30] as const;

export const InvitationInputSchema = z.object({
  /** Only an account of this address may use it; anyone with the link when left out. */
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)).optional(),
  /** The first name of whom it is for. */
  name: z.string().trim().min(1).max(60).optional(),
  expiresInDays: z.literal(INVITATION_LIFETIMES_DAYS).default(7),
});

export type InvitationInput = z.input<typeof InvitationInputSchema>;

export const INVITATION_STATES = ['pending', 'used', 'expired'] as const;

const InvitationAccountSchema = z.object({ id: z.string(), name: z.string() });

export const InvitationSchema = z.object({
  id: z.uuidv4(),
  email: z.string().nullable(),
  name: z.string().nullable(),
  state: z.enum(INVITATION_STATES),
  createdAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  /** Who created it; `null` once that account is deleted. */
  createdBy: InvitationAccountSchema.nullable(),
  usedAt: z.iso.datetime().nullable(),
  /** The account it created; `null` while unused, or once that account is deleted. */
  usedBy: InvitationAccountSchema.nullable(),
});

export type Invitation = z.infer<typeof InvitationSchema>;

/** Newest first. Used and expired ones stay listed a while, then go. */
export const InvitationListSchema = z.object({
  invitations: z.array(InvitationSchema),
});

export type InvitationList = z.infer<typeof InvitationListSchema>;

export const CreatedInvitationSchema = z.object({
  invitation: InvitationSchema,
  /** The link to give: the register page with the invitation's token. Never shown again. */
  url: z.url(),
});

export type CreatedInvitation = z.infer<typeof CreatedInvitationSchema>;
