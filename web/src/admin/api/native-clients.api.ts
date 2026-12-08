import { fillPath } from '@ismou-workspace/contracts';
import {
  CORE_WEB_API_PATHS,
  EnrolledNativeClientListSchema,
  EnrolledNativeClientSchema,
  type NativeClientEnrollment,
} from '@ismou-workspace/core-contracts';
import { fetchJson, fetchNoContent } from '@ismou-workspace/web-kit';

export function fetchNativeClients(signal?: AbortSignal) {
  return fetchJson(CORE_WEB_API_PATHS.nativeClients, EnrolledNativeClientListSchema, { signal });
}

export function enrollNativeClient(enrollment: NativeClientEnrollment) {
  return fetchJson(CORE_WEB_API_PATHS.nativeClients, EnrolledNativeClientSchema, {
    method: 'POST',
    body: enrollment,
  });
}

export function revokeNativeClient(clientId: string) {
  return fetchNoContent(fillPath(CORE_WEB_API_PATHS.nativeClient, { clientId }), {
    method: 'DELETE',
  });
}
