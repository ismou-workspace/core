import {
  type AccountWithPermissions,
  CORE_WEB_API_PATHS,
  type CurrentAccountResponse,
  RegistrationInputSchema,
  SignInInputSchema,
} from '@ismou-workspace/core-contracts';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import type { AccountService } from '../accounts/account.service';
import type { BrowserSessionService } from './browser-session.service';
import type { CoreCookies } from './core.cookies';
import type { DeviceService } from './device.service';

export interface BrowserSessionRoutesOptions {
  accountService: AccountService;
  browserSessions: BrowserSessionService;
  devices: Pick<DeviceService, 'signOutCurrent'>;
  cookies: CoreCookies;
}

/** Registration, sign-in and sign-out on the core. */
export function createBrowserSessionRoutes({
  accountService,
  browserSessions,
  devices,
  cookies,
}: BrowserSessionRoutesOptions) {
  /** The signed-in account with its preferences; both `null` when signed out. */
  const responseFor = (current: AccountWithPermissions | undefined): CurrentAccountResponse => ({
    current: current ?? null,
    preferences: (current && accountService.findPreferences(current.account.id)) ?? null,
  });

  return new Hono()
    .post(
      CORE_WEB_API_PATHS.registrations,
      validate('json', RegistrationInputSchema),
      async (context) => {
        const current = await accountService.register(context.req.valid('json'));
        cookies.session.write(
          context,
          browserSessions.start(current.account.id, context.req.header('user-agent') ?? ''),
        );
        return context.json(responseFor(current), 201);
      },
    )

    .post(CORE_WEB_API_PATHS.sessions, validate('json', SignInInputSchema), async (context) => {
      const current = await accountService.authenticate(context.req.valid('json'));
      cookies.session.write(
        context,
        browserSessions.start(current.account.id, context.req.header('user-agent') ?? ''),
      );
      return context.json(responseFor(current));
    })

    .get(CORE_WEB_API_PATHS.currentSession, (context) => {
      const token = cookies.session.read(context);
      const accountId = token ? browserSessions.findAccountId(token) : undefined;
      const current = accountId ? accountService.findWithPermissions(accountId) : undefined;
      context.header('Cache-Control', 'no-store');
      return context.json(responseFor(current));
    })

    .delete(CORE_WEB_API_PATHS.currentSession, (context) => {
      const token = cookies.session.read(context);
      if (token) devices.signOutCurrent(token);
      cookies.session.clear(context);
      return context.body(null, 204);
    });
}
