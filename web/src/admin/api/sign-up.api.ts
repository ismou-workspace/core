import { fillPath } from '@ismou-workspace/contracts';
import {
  CORE_WEB_API_PATHS,
  CreatedInvitationSchema,
  type InvitationInput,
  InvitationListSchema,
  SignUpSettingSchema,
} from '@ismou-workspace/core-contracts';
import { fetchJson, fetchNoContent } from '@ismou-workspace/web-kit';

export function fetchSignUpSetting(signal?: AbortSignal) {
  return fetchJson(CORE_WEB_API_PATHS.signUpSetting, SignUpSettingSchema, { signal });
}

export function setSignUpOpen(open: boolean) {
  return fetchJson(CORE_WEB_API_PATHS.signUpSetting, SignUpSettingSchema, {
    method: 'PUT',
    body: { open },
  });
}

export function fetchInvitations(signal?: AbortSignal) {
  return fetchJson(CORE_WEB_API_PATHS.invitations, InvitationListSchema, { signal });
}

export function createInvitation(input: InvitationInput) {
  return fetchJson(CORE_WEB_API_PATHS.invitations, CreatedInvitationSchema, {
    method: 'POST',
    body: input,
  });
}

export function revokeInvitation(invitationId: string) {
  return fetchNoContent(fillPath(CORE_WEB_API_PATHS.invitation, { invitationId }), {
    method: 'DELETE',
  });
}
