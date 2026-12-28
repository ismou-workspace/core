import { z } from 'zod';
import { PASSWORD_MIN_LENGTH } from './core-api.ts';
import { InvitationTokenSchema } from './sign-up.ts';

/* A link an administrator creates, for one account to choose a new password. */

export const PASSWORD_RESET_API_PATHS = {
  /** POST `{ token }` → `PasswordResetInfo`; 404 when the link no longer works. */
  lookup: '/api/password-resets/lookup',
  /** POST `PasswordResetInput` → `CurrentAccountResponse`, signed in. */
  completion: '/api/password-resets/completion',
} as const;

/** The secret of the link: random, kept only as its hash, as an invitation's. */
export const PasswordResetLookupSchema = z.object({ token: InvitationTokenSchema });
export type PasswordResetLookup = z.infer<typeof PasswordResetLookupSchema>;

export const PasswordResetInfoSchema = z.object({
  email: z.string(),
  expiresAt: z.iso.datetime(),
});
export type PasswordResetInfo = z.infer<typeof PasswordResetInfoSchema>;

export const PasswordResetInputSchema = z.object({
  token: InvitationTokenSchema,
  password: z.string().min(PASSWORD_MIN_LENGTH).max(256),
});
export type PasswordResetInput = z.input<typeof PasswordResetInputSchema>;
