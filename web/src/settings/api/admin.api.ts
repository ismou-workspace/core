import { fillPath } from '@ismou-workspace/contracts';
import {
  type AppRepositoryInput,
  AppRepositoryListSchema,
  AppRepositorySchema,
  CORE_SETTINGS_APP_ID,
  CORE_UPDATE_API_PATHS,
  CORE_WEB_API_PATHS,
  CoreStatusSchema,
  EnrolledAppListSchema,
  EnrolledAppSchema,
  type EnrollmentRequest,
  EnrollmentReviewSchema,
  InstallationListSchema,
  InstallationSchema,
  MARKETPLACE_API_PATHS,
} from '@ismou-workspace/core-contracts';
import { fetchJson, fetchNoContent } from '@ismou-workspace/web-kit';
import { runSettingsAction, type SettingsTarget } from './settings.api';

/** Ismou's own administration settings. */
export const CORE_ADMINISTRATION: SettingsTarget = {
  appId: CORE_SETTINGS_APP_ID,
  scope: 'administration',
};

export const fetchEnrolledApps = (signal?: AbortSignal) =>
  fetchJson(CORE_WEB_API_PATHS.apps, EnrolledAppListSchema, { signal });

export const fetchInstallations = (signal?: AbortSignal) =>
  fetchJson(MARKETPLACE_API_PATHS.installations, InstallationListSchema, { signal });

export const installApp = (repositoryId: string) =>
  fetchJson(MARKETPLACE_API_PATHS.installations, InstallationSchema, {
    method: 'POST',
    body: { repositoryId },
  });

export const updateInstallation = (appId: string) =>
  fetchJson(fillPath(MARKETPLACE_API_PATHS.installation, { appId }), InstallationSchema, {
    method: 'PUT',
  });

export const fetchRepositories = (signal?: AbortSignal) =>
  fetchJson(MARKETPLACE_API_PATHS.repositories, AppRepositoryListSchema, { signal });

export const addRepository = (input: AppRepositoryInput) =>
  fetchJson(MARKETPLACE_API_PATHS.repositories, AppRepositorySchema, {
    method: 'POST',
    body: input,
  });

export const removeRepository = (repositoryId: string) =>
  fetchNoContent(fillPath(MARKETPLACE_API_PATHS.repository, { repositoryId }), {
    method: 'DELETE',
  });

export const fetchCoreStatus = (fresh: boolean, signal?: AbortSignal) =>
  fetchJson(
    fresh ? `${CORE_UPDATE_API_PATHS.update}?fresh=true` : CORE_UPDATE_API_PATHS.update,
    CoreStatusSchema,
    { signal },
  );

export const updateCore = () =>
  fetchJson(CORE_UPDATE_API_PATHS.update, CoreStatusSchema, { method: 'POST' });

export const reviewEnrollment = (request: EnrollmentRequest) =>
  fetchJson(CORE_WEB_API_PATHS.enrollmentReviews, EnrollmentReviewSchema, {
    method: 'POST',
    body: request,
  });

export const enrollApp = (request: EnrollmentRequest) =>
  fetchJson(CORE_WEB_API_PATHS.apps, EnrolledAppSchema, { method: 'POST', body: request });

/** A native client is enrolled by the settings page's action, its manifest as pasted. */
export const enrollClient = (manifest: string) =>
  runSettingsAction(CORE_ADMINISTRATION, 'enroll-client', undefined, { input: { manifest } });

const pendingUpdate = (appId: string) => fillPath(CORE_WEB_API_PATHS.appPendingUpdate, { appId });

export const approveUpdate = (appId: string) =>
  fetchJson(pendingUpdate(appId), EnrolledAppSchema, { method: 'POST' });

export const declineUpdate = (appId: string) =>
  fetchNoContent(pendingUpdate(appId), { method: 'DELETE' });
