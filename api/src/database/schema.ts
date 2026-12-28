/** Every table of the core. drizzle-kit generates migrations from these exports. */
export { accounts } from '../modules/accounts/account.entity';
export { accountPermissions } from '../modules/accounts/account-permission.entity';
export { activityEvents } from '../modules/activity/activity-event.entity';
export { accountDeletionNotices } from '../modules/apps/account-deletion-notice.entity';
export { apps } from '../modules/apps/app.entity';
export { appIcons } from '../modules/apps/app-icon.entity';
export * from '../modules/artemis/schema';
export { appConsents } from '../modules/consents/app-consent.entity';
export { entityShares } from '../modules/entities/entity-share.entity';
export { appRepositories } from '../modules/marketplace/app-repository.entity';
export { installations } from '../modules/marketplace/installation.entity';
export { nativeClients } from '../modules/native-clients/native-client.entity';
export {
  nativeSessionCodes,
  nativeSessions,
} from '../modules/native-clients/native-session.entity';
export { notifications } from '../modules/notifications/notification.entity';
export { pushSubscriptions } from '../modules/notifications/push-subscription.entity';
export { oidcRecords } from '../modules/oidc/oidc-record.entity';
export { oidcSecrets } from '../modules/oidc/oidc-secret.entity';
export { passwordResets } from '../modules/password-resets/password-reset.entity';
export { browserSessions } from '../modules/sessions/browser-session.entity';
export { nativeDevices } from '../modules/sessions/native-device.entity';
export { instanceSettings } from '../modules/settings/instance-setting.entity';
export { accountInvitations } from '../modules/sign-up/invitation.entity';
export { storedFiles } from '../modules/storage/stored-file.entity';
