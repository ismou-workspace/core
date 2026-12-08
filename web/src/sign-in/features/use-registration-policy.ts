import { INVITATION_PARAM } from '@ismou-workspace/core-contracts';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { fetchRegistrationPolicy } from '../api/sign-in.api';

/** The invitation token of the page's address (`?invitation=`), if any. */
export function useInvitationToken(): string | undefined {
  const [searchParams] = useSearchParams();
  return searchParams.get(INVITATION_PARAM) ?? undefined;
}

/**
 * How accounts are created now: the first one sets the platform up, then anyone (open sign-up)
 * or only those an administrator invited. With a token, whether that invitation still works.
 */
export function useRegistrationPolicy(invitation?: string) {
  return useQuery({
    queryKey: ['registration-policy', invitation ?? null],
    queryFn: ({ signal }) => fetchRegistrationPolicy(invitation, signal),
  });
}
