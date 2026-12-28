import { CORE_WEB_API_PATHS, type RegistrationPolicy } from '@ismou-workspace/core-contracts';
import type { StubbedRoutes } from '@ismou-workspace/web-kit/testing';
import { fireEvent, screen } from '@testing-library/react';

export const SIGNED_OUT: StubbedRoutes = {
  [`GET ${CORE_WEB_API_PATHS.currentSession}`]: () =>
    Response.json({ current: null, preferences: null }),
};

/** A signed-out browser, and who may sign up. */
export function policy(
  mode: RegistrationPolicy['mode'],
  invitation: RegistrationPolicy['invitation'] = null,
  invitationRefused = false,
): StubbedRoutes {
  return {
    ...SIGNED_OUT,
    [`GET ${CORE_WEB_API_PATHS.registrationPolicy}`]: () =>
      Response.json({ mode, invitation, invitationRefused }),
  };
}

export const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

export const press = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole('button', { name }));
