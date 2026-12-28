import { useQuery } from '@tanstack/react-query';
import { fetchAttachableTypes } from './things.api.ts';

/** The types the attach menu offers, each with the app providing it. */
export function useAttachableTypes() {
  return useQuery({
    queryKey: ['entity-types', 'attachable'] as const,
    queryFn: ({ signal }) => fetchAttachableTypes(signal),
    select: ({ types }) => types,
  });
}
