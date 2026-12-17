import type { EnrollmentWarningCode } from '@ismou-workspace/core-contracts';

/**
 * The core web client's own texts, in English: the source of every other language. Shared
 * texts (`common`, the design system's) come from `@ismou-workspace/translations`; the platform's
 * vocabulary (entities, permissions, activity actions) from `useTranslator()`.
 */
export const en = {
  /** The fields several forms share, and what the client says when they are wrong. */
  fields: {
    name: 'Name',
    email: 'Email',
    password: 'Password',
    passwordHint: (minLength: number) => `At least ${minLength} characters.`,
    errors: {
      name: 'Enter your name.',
      email: 'Enter a valid email address.',
      password: 'Enter your password.',
      passwordLength: (minLength: number) => `Use at least ${minLength} characters.`,
    },
  },
  signIn: {
    slogan: "One password — that's it.",
    signIn: {
      heading: 'Sign in',
      failed: 'Unable to sign in',
      submit: 'Sign in',
      noAccount: 'No account yet?',
      register: 'Create one',
    },
    consent: {
      slogan: 'We need your consent.',
      heading: 'Allow this application',
      loading: 'Loading what the application asks for',
      expired: 'This sign-in expired: start again from the application',
      asks: (name: string) => `${name} would like to use your account to:`,
      /** Under a type the app provides: it may also store the account's entities of that type. */
      stores: (app: string, plural: string) =>
        `${app} can also store your ${plural.toLocaleLowerCase('en')}`,
      /** In place of an address, for an application installed on devices (a native client). */
      native: 'Installed on your devices',
      /** Over what an app a device application calls (an assistant) receives once allowed. */
      callsApp: (client: string, app: string) =>
        `${client} works with ${app}, which would like to use your account to:`,
      new: 'New',
      signedInAs: 'Signed in',
      allow: 'Allow',
      deny: 'Deny',
      failed: 'Unable to answer the application',
    },
    register: {
      heading: 'Create your account',
      failed: 'Unable to create your account',
      submit: 'Create account',
      hasAccount: 'Already have an account?',
      signIn: 'Sign in',
      loading: 'Loading the sign-up page',
      loadFailed: 'Unable to load the sign-up page',
      invited: 'You were invited to join this workspace.',
      invitedEmail: 'The address this invitation is for.',
      setup: {
        slogan: 'Let’s set up your workspace.',
        heading: 'Welcome to Ismou Workspace',
        description:
          'This workspace has no account yet: the one you create now is its administrator. You will then choose who else may sign up, from Admin.',
        submit: 'Create the administrator account',
      },
      closed: {
        title: 'Sign-up is by invitation only',
        description: 'Ask an administrator of this workspace for an invitation link.',
      },
      invalidInvitation: {
        title: 'This invitation no longer works',
        description:
          'It was used, revoked or has expired. Ask an administrator of this workspace for a new one.',
      },
    },
  },
  frame: {
    backHome: 'Back to your account',
  },
  account: {
    name: 'Account',
    navigation: {
      profile: 'Profile',
      security: 'Security',
      appearance: 'Appearance',
      deletion: 'Delete account',
    },
    profile: {
      title: 'Profile',
      description: 'How you appear to the people and applications of this platform.',
      changePicture: 'Change your profile picture',
    },
    security: {
      title: 'Security',
      description: 'How you prove it is you when you sign in.',
      password: {
        title: 'Password',
        description:
          'Changing it signs you out of every other browser, in case someone else knew it.',
        changed: 'Password changed',
        changedDescription: 'Every other browser has been signed out.',
        failed: 'Unable to change your password',
        current: 'Current password',
        new: 'New password',
        confirmation: 'Confirm the new password',
        submit: 'Change password',
        currentMissing: 'Enter your current password.',
        mismatch: 'The two passwords differ.',
      },
    },
    appearance: {
      title: 'Appearance',
      description: 'How Ismou looks and speaks to you, in every application.',
      language: {
        title: 'Language',
        description: 'Applications switch to it the next time they renew your session.',
        label: 'Language',
        saved: 'Language saved',
        failed: 'Unable to change the language',
      },
    },
    deletion: {
      title: 'Delete account',
      description: 'Leave this platform for good.',
      section: {
        title: 'Delete your account',
        description: 'Once deleted, your account is gone for good.',
        consequences: {
          signedOut: 'You are signed out of Ismou and of every application, on every device.',
          erased: 'Your name, email address and permissions are erased. Nobody can restore them.',
          appData:
            'Applications may keep what you stored in them: delete it there first if it matters.',
          emailFreed: 'The email address becomes free: anyone can register with it again.',
        },
        delete: 'Delete my account',
      },
      dialog: {
        title: 'Delete your account for good?',
        description: 'Enter your password to confirm. This cannot be undone.',
        failed: 'Unable to delete your account',
        keep: 'Keep my account',
        confirm: 'Delete my account',
      },
    },
  },
  admin: {
    name: 'Admin',
    home: {
      title: 'Administration',
      restricted: 'Only an administrator can administer this platform.',
    },
    navigation: {
      logs: 'Logs',
      settings: 'Settings',
      marketplace: 'Marketplace',
    },
    restricted: 'Restricted',
    /** The workspace's own settings, by tab: sign-up and invitations, then the apps. */
    settings: {
      title: 'Settings',
      description: 'How this workspace works: who may join it, where its apps live.',
      tabs: 'Settings',
      signUpTab: 'Sign-up',
      appsTab: 'Applications',
      restricted: 'Only an administrator can view these settings.',
      appsRestricted: 'Only an administrator can view the applications’ settings.',
      signUp: {
        title: 'Sign-up',
        description:
          'Whether anyone who reaches this workspace may create an account. Invitation links work either way.',
        label: 'Anyone may sign up',
        openHint: 'Anyone who reaches this workspace can create an account.',
        closedHint: 'Only people with an invitation link can create an account.',
        loadFailed: 'Unable to load the sign-up setting',
        failed: 'Sign-up did not change',
      },
      invitations: {
        title: 'Invitations',
        description:
          'While sign-up is closed, links that each create one account. Each works once, until it expires.',
        createButton: 'Create an invitation',
        loading: 'Loading the invitations',
        loadFailed: 'Unable to load the invitations',
        empty: 'No invitation yet.',
        anyone: 'Anyone with the link',
        deletedAccount: 'Deleted account',
        states: { pending: 'Pending', used: 'Used', expired: 'Expired' },
        createdBy: (name: string, date: string) => `Created by ${name}, ${date}`,
        expires: (date: string) => `Expires ${date}`,
        expired: (date: string) => `Expired ${date}`,
        usedBy: (name: string, date: string) => `Used by ${name}, ${date}`,
        revoke: 'Revoke',
        actionsFor: (name: string) => `Actions for ${name}`,
        revocation: {
          title: 'Revoke this invitation?',
          description: 'Its link stops working at once.',
          descriptionFor: (email: string) => `The link sent to ${email} stops working at once.`,
          confirm: 'Revoke',
          failed: 'The invitation was not revoked',
        },
        create: {
          title: 'Create an invitation',
          description: 'A link that creates one account. Send it yourself, by any means.',
          email: 'Email (optional)',
          emailHint: 'Only this address can then sign up with the link.',
          lifetime: 'Valid for',
          days: (days: number) => (days === 1 ? '1 day' : `${days} days`),
          failed: 'The invitation was not created',
          submit: 'Create the link',
          createdTitle: 'Invitation created',
          createdFor: (email: string) => `Send this link to ${email}: it signs up that address.`,
          createdForAnyone: 'Send this link to the person you invite: it creates one account.',
          shownOnce:
            'Copy it now: it is shown only this once. If it is lost, revoke it and create another.',
          done: 'Done',
        },
      },
    },
    /** The search across Admin, and the boxes filtering its lists. */
    search: {
      placeholder: 'Search in Admin',
      recentAccounts: 'Recent users',
      administrator: 'Administrator',
      accounts: 'Search users',
      apps: 'Search applications',
      noMatchDescription: 'Check the spelling, or search by another word.',
      clear: 'Clear search',
    },
    permissions: {
      none: 'No permissions',
      standard: 'Standard permissions',
      standardDescription: 'Its profile, and its own data in every application',
    },
    /** What an app may do: its permissions, its entity types, what it provides and handles. */
    capabilities: {
      version: (version: number) => `version ${version}`,
      provided: 'Provided by this application',
      permissions: (count: number) => (count === 1 ? '1 permission' : `${count} permissions`),
      provides: (count: number) => (count === 1 ? 'Provides 1 type' : `Provides ${count} types`),
      unlisted: 'Not in the app switcher',
      assistant: 'Assistant',
      /** The assistant every app shows: the first, in the apps' order, offering itself. */
      assistantInUse: 'Assistant in use',
      offersAssistant: 'Offers itself as the assistant in every app',
      /** After a kind's name: new entities of the kind start from the app's template. */
      template: 'template',
    },
    accounts: {
      description: 'Everyone with an account on this platform, and what they are allowed to do.',
      restricted: 'Only an administrator can view users.',
      loading: 'Loading users',
      failed: 'Unable to load users',
      noMatch: (query: string) => `No users match “${query}”`,
      count: (shown: number, total: number) => {
        const noun = total === 1 ? 'user' : 'users';
        return shown === total ? `${total} ${noun}` : `${shown} of ${total} ${noun}`;
      },
      actionsFor: (name: string) => `Actions for ${name}`,
      editPermissions: 'Edit permissions',
      editPermissionsOf: (name: string) => `Edit permissions of ${name}`,
      copyEmail: 'Copy email',
      rights: {
        title: (name: string) => `Administration rights of ${name}`,
        description:
          'Every account can use its profile and the applications. These rights let it administer the platform too.',
        failed: 'Unable to save',
      },
    },
    apps: {
      description:
        'Applications connected to this platform. People sign into them with their Ismou account.',
      restricted: 'Only an administrator can view applications.',
      loading: 'Loading applications',
      failed: 'Unable to load applications',
      empty: {
        title: 'No applications yet',
        canManage:
          'An application shows its manifest until it is enrolled: paste it here with Enroll an application.',
        cannotManage: 'Applications appear here once an administrator enrolls them.',
      },
      noMatch: (query: string) => `No applications match “${query}”`,
      count: (shown: number, total: number) => {
        const noun = total === 1 ? 'application' : 'applications';
        return shown === total ? `${total} ${noun}` : `${shown} of ${total} ${noun}`;
      },
      enrolled: (host: string, date: string) => `${host} · enrolled ${date}`,
      actionsFor: (name: string) => `Actions for ${name}`,
      open: 'Open app',
      openNamed: (name: string) => `Open ${name}`,
      copyAddress: 'Copy address',
      revoke: 'Revoke',
      reorderFailed: 'Unable to reorder the applications',
      details: {
        open: 'View details',
        title: 'Application details',
        description: (name: string) => `What ${name} may do on this platform.`,
        permissions: 'It can',
        types: 'Entity types',
        provides: 'It provides',
        kinds: 'It supports',
        handles: 'It handles',
        identifier: 'Identifier',
      },
      revocation: {
        title: (name: string) => `Revoke ${name}?`,
        description: (name: string) =>
          `Everyone will be signed out of ${name} and it will no longer be able to sign anyone in. You can enroll it again later.`,
        deleteFiles: 'Also delete its files',
        deleteFilesDescription: (name: string) =>
          `The files ${name} stored on the platform. Keep them to enroll it again with its files.`,
        failed: 'Unable to revoke',
        confirm: 'Revoke',
      },
      update: {
        pending: 'Update to approve',
        review: 'Review the update',
        title: (name: string) => `${name} asks for more`,
        description:
          'Its update asks for more than you approved. Until you approve it, it keeps what it has; once approved, people allow the new permissions the next time they sign in.',
        address: 'Address',
        moved: (from: string, to: string) => `From ${from} to ${to}`,
        permissions: 'It would also be able to',
        types: 'New or newer entity types',
        provides: 'It would also provide',
        kinds: 'It would also support',
        handles: 'It would also handle',
        approve: 'Approve',
        decline: 'Decline',
        failed: 'Unable to decide on the update',
      },
    },
    /** Native clients: applications installed on devices (the mobile apps), with no address. */
    nativeClients: {
      title: 'Installed applications',
      description:
        'Applications installed on phones and computers. People sign in to them with their Ismou account.',
      loading: 'Loading the installed applications',
      failed: 'Unable to load the installed applications',
      empty: 'No installed application is enrolled.',
      enrolled: (date: string) => `Enrolled on ${date}`,
      permissionCount: (count: number) => (count > 1 ? `${count} permissions` : '1 permission'),
      builtIn: 'Built in',
      enrollment: {
        title: 'Enroll an installed application',
        description: 'Paste the manifest it comes with, then review what it asks for.',
        manifestHint: 'Its publisher provides it: `native-client.json` for the Ismou mobile apps.',
        invalidManifest: 'This is not the manifest of an installed application.',
        redirects: 'Returns to',
        handOff: 'People can sign in to it at once. Enrolling it again signs every device out.',
      },
      revocation: {
        title: (name: string) => `Revoke ${name}?`,
        description: (name: string) =>
          `Every device signed in to ${name} is signed out, and nobody can sign in to it any more. You can enroll it again later.`,
        failed: 'Unable to revoke',
        confirm: 'Revoke',
      },
    },
    enrollment: {
      title: 'Enroll an application',
      description: 'Give the address of the application, then review what it asks for.',
      reviewDescription: 'Review what it asks for before connecting it to Ismou.',
      address: 'Address',
      addressHint:
        'Where the application lives. Ismou reads its manifest there: an unenrolled application also links here by itself.',
      invalidAddress: 'Enter the full address of the application, starting with https://.',
      pasteInstead: 'Paste its manifest instead',
      addressInstead: 'Give its address instead',
      manifest: 'Manifest',
      manifestHint: 'An application shows its manifest until it is enrolled: copy it from there.',
      invalidManifest: 'This is not an application manifest.',
      review: 'Review',
      reviewFailed: 'Unable to review this application',
      handOff: (host: string) =>
        `${host} notices it is enrolled within a few seconds: people can then sign in to it.`,
      enrolled: (name: string) => `${name} is enrolled`,
      failed: 'Enrollment failed',
      enroll: (name: string) => `Enroll ${name}`,
      checks: 'Checks',
      permissions: 'It will be able to',
      types: 'Entity types',
      provides: 'It will provide',
      kinds: 'It will support',
      handles: 'It will handle',
      identifier: 'Identifier',
      allClear: 'Nothing unusual about this application.',
      warnings: {
        insecure_transport: {
          title: 'Unencrypted connection',
          description:
            'This application is not served over HTTPS. The data it receives could be intercepted.',
        },
        replaces_enrolled_app: {
          title: 'Already enrolled',
          description:
            'This application is already enrolled. Enrolling it again replaces what it may do and signs everyone out of it; its data and files stay.',
        },
        shares_core_origin: {
          title: 'Shares the address of Ismou',
          description:
            'This application lives under the address of Ismou. Its pages could act as anyone signed in to Ismou, administrators included: only enroll it if you trust it as much as Ismou itself.',
        },
        sensitive_permissions: {
          title: 'Sensitive permissions',
          description:
            'This application asks for permissions that let it act on behalf of the people who use it. Only enroll applications you trust.',
        },
        any_type_permissions: {
          title: 'Permissions on every type',
          description:
            'This application asks for permissions on every type of entity, those of applications enrolled later included. People allow each type when they sign in to it.',
        },
      } satisfies Record<EnrollmentWarningCode, { title: string; description: string }>,
    },
    core: {
      title: 'Ismou',
      loading: 'Loading Ismou’s version',
      loadFailed: 'Unable to load Ismou’s version',
      version: (version: string) => `Ismou ${version}`,
      upToDate: 'Up to date',
      available: (version: string) => `Version ${version} is available.`,
      unavailable: 'Unable to look for a new version.',
      badges: { updating: 'Updating', available: 'Update available', upToDate: 'Up to date' },
      steps: {
        downloading: (version: string) => `Downloading version ${version}…`,
        installing: (version: string) => `Installing version ${version}…`,
        restarting: 'Restarting Ismou…',
        reloading: 'Ismou is back: loading the new version…',
      },
      progress: 'Progress of the update',
      notes: 'Release notes',
      check: 'Check for updates',
      checked: 'Ismou and its apps are up to date',
      checkFailed: 'Unable to look for a new version',
      update: (version: string) => `Update to ${version}`,
      updating: 'Updating',
      updated: (version: string) => `Ismou was updated to ${version}`,
      appsBusy: 'Apps are being installed or updated: wait until they are done.',
      notUpdatable: (version: string) =>
        `Version ${version} is out. This Ismou doesn’t update itself: pull its new image.`,
      failed: 'Ismou was not updated',
      rolledBack: {
        title: (to: string, from: string) => `Version ${to} didn’t start: ${from} runs again`,
        description: 'Its data was restored as it was before. What it said before it stopped:',
      },
      confirm: {
        title: (version: string) => `Update Ismou to ${version}?`,
        description:
          'Ismou downloads it, then restarts on it: everyone loses it for a few seconds, the apps included. If the new version doesn’t start, the current one runs again, with its data as it was.',
        appsKeepRunning: 'Every app keeps running.',
        appsTitle: 'Some apps change with it',
        appUpdates: (name: string, version: string) => `${name} updates to ${version} with it.`,
        appPauses: (name: string) =>
          `${name} pauses until it releases a version for this Ismou, then installs it by itself.`,
        othersKeepRunning: 'Every other app keeps running.',
        actionWithApps: (count: number) =>
          count === 1 ? 'Update Ismou and 1 app' : `Update Ismou and ${count} apps`,
        notes: 'Read the release notes',
        action: (version: string) => `Update to ${version}`,
      },
    },
    updates: {
      available: (count: number) =>
        count === 1 ? 'An update is available' : `${count} updates are available`,
      description: 'Each app restarts on its new version, in a few seconds.',
      updating: (done: number, total: number) => `Updating: ${done} of ${total}`,
      needsCoreTitle: (count: number) =>
        count === 1 ? 'An update waits for Ismou' : `${count} updates wait for Ismou`,
      needsCore: (names: string) => `${names}: update Ismou first.`,
      waitingForCore: 'Ismou is being updated: apps wait until it is back.',
      updateOne: 'Update',
      updateAll: 'Update all',
      updated: (name: string, version: string) => `${name} was updated to ${version}`,
      installed: (name: string) => `${name} was installed`,
      restarting: (name: string) => `Restarting ${name}…`,
      restarted: (name: string) => `${name} restarted`,
      failedNamed: (name: string) => `${name} didn’t start`,
      failed: 'The apps were not updated',
    },
    marketplace: {
      compatibility: {
        coreOutdated: 'Needs the Ismou update',
        appOutdated: 'Made for an older Ismou',
      },
      coreUpdating: 'Ismou is being updated: wait until it is back.',
      installing: 'Installing',
      addressing: {
        title: 'App addresses',
        description:
          'Under a path of Ismou’s address, or each on a subdomain of it: an origin of its own, safer, which needs a DNS record and certificate per app (or a wildcard). Apps enrolled from elsewhere keep their own address.',
        label: 'Address',
        modes: { path: 'Under a path', subdomain: 'On subdomains' },
        example: (url: string) => `For example ${url}`,
        current: (mode: string, url: string) => `${mode}: for example ${url}.`,
        loadFailed: 'Unable to load where apps live',
        failed: 'The apps did not move',
        switched: 'The apps restart at their new address.',
        confirm: {
          title: (mode: string) => `Move the apps: ${mode.toLowerCase()}?`,
          toSubdomains: (url: string) =>
            `Each app moves to a subdomain of Ismou (${url}). Ismou first checks that each app’s subdomain reaches it: give your proxy these addresses with their certificates (in Coolify, add them to Ismou’s domains), and a DNS record for each, or a wildcard one.`,
          toPaths: (url: string) =>
            `Each app moves back under a path of Ismou’s address (${url}). Its subdomain redirects there while the DNS record stays.`,
          restart:
            'Every app restarts at its new address, which takes a few seconds. Old links lead to the new addresses; people sign in to the apps again, through Ismou.',
          action: 'Move the apps',
        },
      },
      title: 'Marketplace',
      description:
        'Applications from the repositories you trust: Ismou downloads them, runs them under its own address and enrolls them.',
      restricted: 'Only an administrator can manage the marketplace.',
      loading: 'Loading the marketplace',
      loadFailed: 'Unable to load the marketplace',
      failed: 'That did not work',
      actionsFor: (name: string) => `Actions for ${name}`,
      install: 'Install',
      enroll: 'Enroll',
      update: (version: string) => `Update to ${version}`,
      version: (version: string) => `Version ${version}`,
      restart: 'Restart',
      removeRepository: 'Remove the repository',
      builtIn: 'Built in',
      repositoryRemoved: 'Its repository was removed: it keeps running.',
      states: {
        installing: 'Installing',
        starting: 'Starting',
        running: 'Running',
        stopped: 'Stopped',
        failed: 'Failed',
        waiting: 'Waiting for its release',
        notEnrolled: 'Not enrolled',
      },
      empty: {
        title: 'No repository yet',
        description: 'Add the repository of an application to install it from here.',
      },
      addRepository: {
        title: 'Add a repository',
        description: 'The marketplace lists the application it describes, in its ismou-app.json.',
        url: 'Address',
        urlHint: 'A GitHub repository, or one of its folders (…/tree/main/apps/drive).',
        invalidUrl: 'Enter the full address of the repository, starting with https://.',
        trust: {
          title: 'Only a repository you trust',
          description:
            'Ismou runs what it publishes, under its own address: its applications can do anything Ismou can.',
        },
        failed: 'Unable to add this repository',
        confirm: 'Add',
      },
      uninstall: {
        action: 'Uninstall',
        title: (name: string) => `Uninstall ${name}?`,
        description: (name: string) =>
          `${name} stops running and is revoked: everyone is signed out of it.`,
        deleteData: 'Also delete its data',
        deleteDataDescription: (name: string) =>
          `Everything ${name} stored goes for good, its files on Ismou included.`,
        failed: 'Unable to uninstall',
        confirm: 'Uninstall',
      },
    },
    logs: {
      title: 'Logs',
      description: 'Who did what on the platform, and from which application. Kept for 90 days.',
      restricted: 'Only an administrator can view the activity logs.',
      label: 'Activity',
      loading: 'Loading activity',
      failed: 'Unable to load the activity',
      noMatch: {
        title: 'No matching activity',
        description: 'Nothing happened that matches these filters in the last 90 days.',
      },
      empty: {
        title: 'No activity yet',
        description: 'Sign-ins, changes and what applications report appear here.',
      },
      clearFilters: 'Clear filters',
      columns: {
        time: 'Time',
        level: 'Level',
        action: 'Action',
        app: 'Application',
      },
      row: (action: string, time: string) => `${action}, ${time}`,
      actionsFor: (action: string) => `Actions for ${action}`,
      loadOlder: 'Load older activity',
      end: (count: number) =>
        `${count === 1 ? '1 event' : `${count} events`} · beginning of the log`,
      justNow: 'just now',
      coreApp: 'Ismou core',
      deletedAccount: 'Deleted account',
      noAccount: 'No account',
      deletedApp: 'Deleted app',
      levels: {
        info: 'Info',
        warn: 'Warning',
        error: 'Error',
      },
      filters: {
        label: 'Filters',
        clear: 'Clear filters',
        account: {
          filterBy: 'Filter by user',
          search: 'Search users',
          placeholder: 'Search by name or email',
          all: 'All users',
          restricted: (permission: string) =>
            `Listing users requires the “${permission}” permission. Open an event to filter by its user.`,
        },
        app: {
          label: 'Application',
          filterBy: 'Filter by application',
          all: 'All applications',
        },
        level: {
          label: 'Level',
          filterBy: 'Filter by level',
          all: 'All levels',
          warn: 'Warnings and errors',
          error: 'Errors only',
        },
        action: {
          label: 'Action',
          filterBy: 'Filter by action',
          all: 'All actions',
          other: 'Other',
          /** The groups of the menu, by the actions' namespace; others show it capitalised. */
          groups: {
            account: 'Accounts',
            admin: 'Administration',
            app: 'Applications',
            entity: 'Sharing',
            storage: 'Storage',
          },
        },
      },
      event: {
        level: 'Level',
        action: 'Action',
        account: 'Account',
        app: 'Application',
        eventId: 'Event ID',
        accountId: 'Account ID',
        appId: 'Application ID',
        details: 'Details',
        noDetails: 'No details.',
        onlyAction: 'Show only this action',
        onlyAccount: "Show only this account's activity",
        onlyApp: "Show only this application's activity",
      },
    },
  },
};

export type CoreMessages = typeof en;
