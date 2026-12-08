import {
  CORE_WEB_API_PATHS,
  type CreatedInvitation,
  INVITATION_PARAM,
  InvitationInputSchema,
  type InvitationList,
  type RegistrationPolicy,
  RegistrationPolicyQuerySchema,
  type SignUpSetting,
  SignUpSettingSchema,
} from '@ismou-workspace/core-contracts';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import type { RequirePermissions } from '../sessions/require-permissions.middleware';
import type { SignUpService } from './sign-up.service';

export interface SignUpRoutesOptions {
  signUpService: SignUpService;
  requirePermissions: RequirePermissions;
}

/**
 * What the sign-up page offers (public), and who may sign up: the setting and the invitations,
 * for administrators of accounts (`admin:accounts:*`).
 */
export function createSignUpRoutes({ signUpService, requirePermissions }: SignUpRoutesOptions) {
  const read = requirePermissions('admin:accounts:read');
  const write = requirePermissions('admin:accounts:write');

  return new Hono()
    .get(
      CORE_WEB_API_PATHS.registrationPolicy,
      validate('query', RegistrationPolicyQuerySchema),
      (context) => {
        context.header('Cache-Control', 'no-store');
        const token = context.req.valid('query')[INVITATION_PARAM];
        return context.json(signUpService.policy(token) satisfies RegistrationPolicy);
      },
    )
    .get(CORE_WEB_API_PATHS.signUpSetting, read, (context) =>
      context.json(signUpService.setting() satisfies SignUpSetting),
    )
    .put(
      CORE_WEB_API_PATHS.signUpSetting,
      write,
      validate('json', SignUpSettingSchema),
      (context) =>
        context.json(
          signUpService.setOpen(
            context.req.valid('json').open,
            context.get('current').account.id,
          ) satisfies SignUpSetting,
        ),
    )
    .get(CORE_WEB_API_PATHS.invitations, read, (context) =>
      context.json(signUpService.list() satisfies InvitationList),
    )
    .post(
      CORE_WEB_API_PATHS.invitations,
      write,
      validate('json', InvitationInputSchema),
      (context) =>
        context.json(
          signUpService.create(
            context.req.valid('json'),
            context.get('current').account.id,
          ) satisfies CreatedInvitation,
          201,
        ),
    )
    .delete(CORE_WEB_API_PATHS.invitation, write, (context) => {
      signUpService.revoke(context.req.param('invitationId'), context.get('current').account.id);
      return context.body(null, 204);
    });
}
