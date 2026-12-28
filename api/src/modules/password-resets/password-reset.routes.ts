import {
  type CurrentAccountResponse,
  PASSWORD_RESET_API_PATHS,
  type PasswordResetInfo,
  PasswordResetInputSchema,
  PasswordResetLookupSchema,
} from '@ismou-workspace/core-contracts';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import type { AccountService } from '../accounts/account.service';
import type { CoreCookies } from '../sessions/core.cookies';
import type { PasswordResetService } from './password-reset.service';

export interface PasswordResetRoutesOptions {
  passwordResets: PasswordResetService;
  accountService: Pick<AccountService, 'findPreferences'>;
  cookies: CoreCookies;
}

/** What the page of a reset link calls: public, the link's token being the right to. */
export function createPasswordResetRoutes({
  passwordResets,
  accountService,
  cookies,
}: PasswordResetRoutesOptions) {
  return new Hono()
    .post(
      PASSWORD_RESET_API_PATHS.lookup,
      validate('json', PasswordResetLookupSchema),
      (context) => {
        context.header('Cache-Control', 'no-store');
        const { token } = context.req.valid('json');
        return context.json(passwordResets.lookup(token) satisfies PasswordResetInfo);
      },
    )
    .post(
      PASSWORD_RESET_API_PATHS.completion,
      validate('json', PasswordResetInputSchema),
      async (context) => {
        const { token, password } = context.req.valid('json');
        const { current, sessionToken } = await passwordResets.complete(
          token,
          password,
          context.req.header('user-agent') ?? '',
        );
        cookies.session.write(context, sessionToken);
        return context.json({
          current,
          preferences: accountService.findPreferences(current.account.id) ?? null,
        } satisfies CurrentAccountResponse);
      },
    );
}
