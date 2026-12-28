import { RETURN_TO_PARAM, sanitizeReturnPath } from '@ismou-workspace/contracts';
import { useSearchParams } from 'react-router';

/** `path` carrying `returnTo` along, so a redirect-based flow can come back to it. */
export function withReturnTo(path: string, returnTo: string | null): string {
  if (returnTo === null) return path;
  return `${path}?${new URLSearchParams({ [RETURN_TO_PARAM]: returnTo })}`;
}

/** The sanitized `RETURN_TO_PARAM` of the current page, or `null` when absent. */
export function useReturnTo(): string | null {
  const [searchParams] = useSearchParams();
  const returnTo = searchParams.get(RETURN_TO_PARAM);
  return returnTo === null ? null : sanitizeReturnPath(returnTo);
}
