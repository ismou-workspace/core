import type { InvitationInput, SignUpSetting } from '@ismou-workspace/core-contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createInvitation,
  fetchInvitations,
  fetchSignUpSetting,
  revokeInvitation,
  setSignUpOpen,
} from '../../api/sign-up.api';

const SIGN_UP_SETTING_QUERY_KEY = ['sign-up-setting'] as const;
const INVITATIONS_QUERY_KEY = ['invitations'] as const;

/** Whether anyone may sign up, or only with an invitation. */
export function useSignUpSetting({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    enabled,
    queryKey: SIGN_UP_SETTING_QUERY_KEY,
    queryFn: ({ signal }) => fetchSignUpSetting(signal),
  });
}

/** Opens or closes sign-up: shown switched at once, back as it was if that fails. */
export function useSetSignUpOpen() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: setSignUpOpen,
    onMutate: async (open) => {
      await queryClient.cancelQueries({ queryKey: SIGN_UP_SETTING_QUERY_KEY });
      const previous = queryClient.getQueryData<SignUpSetting>(SIGN_UP_SETTING_QUERY_KEY);
      queryClient.setQueryData<SignUpSetting>(SIGN_UP_SETTING_QUERY_KEY, { open });
      return { previous };
    },
    onError: (_error, _open, context) => {
      if (context?.previous) {
        queryClient.setQueryData(SIGN_UP_SETTING_QUERY_KEY, context.previous);
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: SIGN_UP_SETTING_QUERY_KEY }),
  });
}

/** The invitations, newest first. */
export function useInvitations() {
  return useQuery({
    queryKey: INVITATIONS_QUERY_KEY,
    queryFn: ({ signal }) => fetchInvitations(signal),
  });
}

/** Creates an invitation: its link comes back this once. */
export function useCreateInvitation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: InvitationInput) => createInvitation(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: INVITATIONS_QUERY_KEY }),
  });
}

/** Revokes an unused invitation: its link stops working. */
export function useRevokeInvitation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: revokeInvitation,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: INVITATIONS_QUERY_KEY }),
  });
}
