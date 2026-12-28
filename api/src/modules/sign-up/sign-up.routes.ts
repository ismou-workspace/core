import {
  CORE_WEB_API_PATHS,
  INVITATION_PARAM,
  type RegistrationPolicy,
  RegistrationPolicyQuerySchema,
} from '@ismou-workspace/core-contracts';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import type { SignUpService } from './sign-up.service';

export interface SignUpRoutesOptions {
  signUpService: SignUpService;
}

/** What the sign-up page offers, to anyone. */
export function createSignUpRoutes({ signUpService }: SignUpRoutesOptions) {
  return new Hono().get(
    CORE_WEB_API_PATHS.registrationPolicy,
    validate('query', RegistrationPolicyQuerySchema),
    (context) => {
      context.header('Cache-Control', 'no-store');
      const token = context.req.valid('query')[INVITATION_PARAM];
      return context.json(signUpService.policy(token) satisfies RegistrationPolicy);
    },
  );
}
