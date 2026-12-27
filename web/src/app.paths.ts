import { CORE_ADMIN_APPS_PAGE_PATH } from '@ismou-workspace/contracts';
import {
  CORE_ACCOUNT_PAGE_PATH,
  CORE_ADMIN_MARKETPLACE_PAGE_PATH,
  CORE_ADMIN_PAGE_PATH,
  CORE_CONSENT_PAGE_PATH,
  CORE_HOME_PAGE_PATH,
  CORE_SIGN_IN_PAGE_PATH,
} from '@ismou-workspace/core-contracts';

/**
 * Pages of the core web client, which hosts three interfaces (Artemis, Account, Admin) and the sign-in
 * pages. Some are part of the contracts because servers and apps link to them.
 */
export const CORE_WEB_PATHS = {
  /** Artemis, the core's home: its main conversation, side ones and settings (`artemis/`). */
  home: CORE_HOME_PAGE_PATH,
  signIn: CORE_SIGN_IN_PAGE_PATH,
  register: '/register',
  /** Where an app asks the signed-in account for permissions (`:uid`: the interaction). */
  consent: CORE_CONSENT_PAGE_PATH,
  /** Account: the profile is its home. */
  profile: CORE_ACCOUNT_PAGE_PATH,
  security: `${CORE_ACCOUNT_PAGE_PATH}/security`,
  appearance: `${CORE_ACCOUNT_PAGE_PATH}/appearance`,
  accountDeletion: `${CORE_ACCOUNT_PAGE_PATH}/delete`,
  admin: CORE_ADMIN_PAGE_PATH,
  /** The workspace's settings, by tab: sign-up and invitations first. */
  settings: `${CORE_ADMIN_PAGE_PATH}/settings`,
  /** Settings › Applications: where the apps Ismou runs live. */
  appSettings: `${CORE_ADMIN_PAGE_PATH}/settings/apps`,
  /** Settings › Artemis: its providers and what each does. */
  artemisSettings: `${CORE_ADMIN_PAGE_PATH}/settings/artemis`,
  accounts: `${CORE_ADMIN_PAGE_PATH}/accounts`,
  /** Where administrators enroll apps: unenrolled apps link here. */
  apps: CORE_ADMIN_APPS_PAGE_PATH,
  /** App repositories, and the apps the daemon runs from them. */
  marketplace: CORE_ADMIN_MARKETPLACE_PAGE_PATH,
  /** The activity log; its filters live in the search params. */
  logs: `${CORE_ADMIN_PAGE_PATH}/logs`,
} as const;
