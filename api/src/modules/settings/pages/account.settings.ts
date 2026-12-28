import type { SettingsCall, SettingsDefinition } from '@ismou-workspace/app-server';
import type { Locale, SettingsPage } from '@ismou-workspace/contracts';
import {
  AccountUpdateSchema,
  CORE_WEB_API_PATHS,
  PASSWORD_MIN_LENGTH,
} from '@ismou-workspace/core-contracts';
import { FieldError } from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import type { AccountService } from '../../accounts/account.service';
import type { AccountDataGateway } from '../../data/account-data.gateway';
import type { ExportService } from '../../data/export.service';
import type { DeviceService } from '../../sessions/device.service';
import { type Asking, ago } from './settings-kit';

export interface AccountPageOptions {
  accountService: Pick<
    AccountService,
    | 'getWithPermissions'
    | 'findPreferences'
    | 'findPasswordChangedAt'
    | 'isLastGuardian'
    | 'updateProfile'
    | 'updatePreferences'
    | 'changePassword'
    | 'delete'
  >;
  devices: Pick<DeviceService, 'list' | 'signOutCurrent'>;
  accountData: Pick<AccountDataGateway, 'holdersOf'>;
  exportService: Pick<ExportService, 'running'>;
}

const WORDS = {
  en: {
    title: 'Account',
    profile: 'Profile',
    name: 'Name',
    nameHint: 'Shown to other people',
    email: 'Email',
    emailHint: 'Also used to sign in',
    enterName: 'Enter a name',
    enterEmail: 'Enter a valid email address',
    emailTaken: 'Another account uses this address',
    preferences: 'Preferences',
    language: 'Language',
    languageHint: 'Artemis uses it too',
    notifications: 'Notifications',
    notificationsHint: 'Artemis groups the less urgent ones',
    important: 'Important',
    all: 'All',
    none: 'None',
    compactRows: 'Compact rows',
    compactRowsHint: 'Fit more on screen',
    reducedMotion: 'Reduce motion',
    reducedMotionHint: 'Turn off sliding animations',
    security: 'Security',
    changed: (when: string) => `Password changed ${when}`,
    changePassword: 'Change password',
    changePasswordText:
      'Changing it signs you out on your other devices, in case someone else knows it.',
    currentPassword: 'Current password',
    newPassword: 'New password',
    newPasswordHint: `At least ${PASSWORD_MIN_LENGTH} characters.`,
    confirmPassword: 'Confirm new password',
    wrongPassword: 'Incorrect password.',
    mismatch: "The passwords don't match.",
    passwordChanged: 'Password changed. Your other devices have been signed out',
    devices: 'Devices',
    signedIn: (count: number) => (count === 1 ? 'Only this one' : `${count} signed in`),
    data: 'Your data',
    exportData: 'Export all my data',
    exportStarted: 'Export started. Keep this page open until it finishes',
    exportRunning: 'An export is already running.',
    separately: (apps: string) => `${apps} can only be exported from inside the app.`,
    signOut: 'Sign out',
    signOutNote: 'Of every app on this device',
    deleteAccount: 'Delete my account',
    deleteTitle: 'Delete your account?',
    deleteText:
      "You'll be signed out on all your devices. Your name, email and permissions are erased and can't be restored. Apps may keep what you stored in them: delete it there first. Your email address becomes available again.",
    deleteConfirm: 'Delete account',
    lastGuardian:
      "You're the last person who can manage people. Give that permission to someone else first.",
  },
  fr: {
    title: 'Compte',
    profile: 'Profil',
    name: 'Nom',
    nameHint: 'Visible par les autres',
    email: 'Adresse e-mail',
    emailHint: 'Sert aussi à vous connecter',
    enterName: 'Saisissez un nom',
    enterEmail: 'Saisissez une adresse valide',
    emailTaken: 'Un autre compte utilise cette adresse',
    preferences: 'Préférences',
    language: 'Langue',
    languageHint: "Artemis l'utilise aussi",
    notifications: 'Notifications',
    notificationsHint: 'Artemis regroupe les moins urgentes',
    important: 'Importantes',
    all: 'Toutes',
    none: 'Aucune',
    compactRows: 'Lignes serrées',
    compactRowsHint: 'Voir plus de choses à l’écran',
    reducedMotion: 'Moins d’animations',
    reducedMotionHint: 'Arrêter les glissements',
    security: 'Sécurité',
    changed: (when: string) => `Mot de passe changé ${when}`,
    changePassword: 'Changer le mot de passe',
    changePasswordText:
      "Vos autres appareils seront déconnectés, au cas où quelqu'un d'autre le connaîtrait.",
    currentPassword: 'Mot de passe actuel',
    newPassword: 'Nouveau mot de passe',
    newPasswordHint: `Au moins ${PASSWORD_MIN_LENGTH} caractères.`,
    confirmPassword: 'Confirmez le nouveau mot de passe',
    wrongPassword: 'Mot de passe incorrect.',
    mismatch: 'Les mots de passe sont différents.',
    passwordChanged: 'Mot de passe changé. Vos autres appareils ont été déconnectés',
    devices: 'Appareils',
    signedIn: (count: number) => (count === 1 ? 'Seulement celui-ci' : `${count} connectés`),
    data: 'Vos données',
    exportData: 'Exporter toutes mes données',
    exportStarted: 'Export commencé. Gardez cette page ouverte jusqu’à la fin',
    exportRunning: 'Un export est déjà en cours.',
    separately: (apps: string) => `${apps} : à exporter depuis l’app elle-même.`,
    signOut: 'Se déconnecter',
    signOutNote: 'De toutes les apps sur cet appareil',
    deleteAccount: 'Supprimer mon compte',
    deleteTitle: 'Supprimer votre compte ?',
    deleteText:
      "Vous serez déconnecté de tous vos appareils. Votre nom, votre adresse et vos droits sont effacés et ne reviendront pas. Les apps peuvent garder ce que vous y avez mis : supprimez-le d'abord là-bas. Votre adresse redevient disponible.",
    deleteConfirm: 'Supprimer le compte',
    lastGuardian:
      "Vous êtes la dernière personne à pouvoir gérer les comptes. Donnez d'abord ce droit à quelqu'un d'autre.",
  },
} satisfies Record<Locale, unknown>;

/** The signed-in account: its profile, preferences, password and deletion. */
export function accountPage(
  { accountService, devices, accountData, exportService }: AccountPageOptions,
  { current, sessionToken }: Asking,
) {
  const { id } = current.account;

  function page({ locale }: SettingsCall): SettingsPage {
    const words = WORDS[locale];
    const { account } = accountService.getWithPermissions(id);
    const preferences = accountService.findPreferences(id);
    const changedAt = accountService.findPasswordChangedAt(id);
    const guardian = accountService.isLastGuardian(id, []);
    return {
      title: words.title,
      blocks: [
        {
          block: 'section',
          title: words.profile,
          fields: [
            {
              kind: 'text',
              id: 'name',
              label: words.name,
              hint: words.nameHint,
              value: account.name,
              maxLength: 120,
            },
            {
              kind: 'text',
              id: 'email',
              label: words.email,
              hint: words.emailHint,
              value: account.email,
              format: 'email',
            },
          ],
        },
        {
          block: 'section',
          title: words.preferences,
          fields: [
            {
              kind: 'choice',
              id: 'locale',
              label: words.language,
              hint: words.languageHint,
              value: preferences?.locale ?? 'en',
              options: [
                { value: 'en', label: 'English' },
                { value: 'fr', label: 'Français' },
              ],
            },
            {
              kind: 'choice',
              id: 'notifications',
              label: words.notifications,
              hint: words.notificationsHint,
              value: preferences?.notifications ?? 'important',
              options: [
                { value: 'important', label: words.important },
                { value: 'all', label: words.all },
                { value: 'none', label: words.none },
              ],
            },
            {
              kind: 'toggle',
              id: 'compact-rows',
              label: words.compactRows,
              hint: words.compactRowsHint,
              value: preferences?.compactRows ?? false,
            },
            {
              kind: 'toggle',
              id: 'reduced-motion',
              label: words.reducedMotion,
              hint: words.reducedMotionHint,
              value: preferences?.reducedMotion ?? false,
            },
          ],
        },
        {
          block: 'section',
          title: words.security,
          ...(changedAt && { note: words.changed(ago(changedAt, { locale })) }),
          actions: [
            {
              id: 'change-password',
              label: words.changePassword,
              icon: 'key',
              form: {
                title: words.changePassword,
                text: words.changePasswordText,
                submit: words.changePassword,
                blocks: [
                  {
                    block: 'section',
                    fields: [
                      {
                        kind: 'secret',
                        id: 'current',
                        label: words.currentPassword,
                        set: false,
                        required: true,
                      },
                      {
                        kind: 'secret',
                        id: 'next',
                        label: words.newPassword,
                        hint: words.newPasswordHint,
                        set: false,
                        required: true,
                        minLength: PASSWORD_MIN_LENGTH,
                      },
                      {
                        kind: 'secret',
                        id: 'confirm',
                        label: words.confirmPassword,
                        set: false,
                        required: true,
                      },
                    ],
                  },
                ],
              },
            },
            {
              id: 'devices',
              label: `${words.devices}: ${words.signedIn(devices.list(id, sessionToken).length)}`,
              icon: 'devices',
              to: { page: 'devices' },
            },
          ],
        },
        {
          block: 'section',
          title: words.data,
          note: [...exceptions(locale), words.signOutNote].join(' '),
          actions: [
            { id: 'export', label: words.exportData, icon: 'download-simple' },
            { id: 'sign-out', label: words.signOut, icon: 'sign-out' },
            {
              id: 'delete-account',
              label: words.deleteAccount,
              icon: 'trash',
              tone: 'danger',
              ...(guardian && { disabled: words.lastGuardian }),
              confirm: {
                title: words.deleteTitle,
                text: words.deleteText,
                label: words.deleteConfirm,
              },
            },
          ],
        },
      ],
    };
  }

  /** What keeps data of the account and gives no file of it: only the app itself can. */
  function exceptions(locale: Locale): string[] {
    const apps = accountData
      .holdersOf(id)
      .filter((holder) => holder.usage && !holder.export)
      .map(({ name }) => name);
    if (!apps.length) return [];
    return [WORDS[locale].separately(new Intl.ListFormat(locale).format(apps))];
  }

  function updateProfile(locale: Locale, field: 'name' | 'email', value: unknown) {
    const words = WORDS[locale];
    const update = AccountUpdateSchema.safeParse({ [field]: value });
    if (!update.success) {
      throw new FieldError({ [field]: field === 'name' ? words.enterName : words.enterEmail });
    }
    try {
      accountService.updateProfile(id, update.data);
    } catch (error) {
      if (error instanceof HTTPException && error.status === 409) {
        throw new FieldError({ email: words.emailTaken });
      }
      throw error;
    }
  }

  const prefer = (update: Parameters<typeof accountService.updatePreferences>[1]) => {
    accountService.updatePreferences(id, update);
  };

  return {
    entries(locale: Locale) {
      const words = WORDS[locale];
      return (
        [
          [words.name, 'name'],
          [words.email, 'email'],
          [words.language, 'locale'],
          [words.notifications, 'notifications'],
          [words.compactRows, 'compact-rows'],
          [words.reducedMotion, 'reduced-motion'],
          [words.changePassword, undefined],
          [words.exportData, undefined],
          [words.deleteAccount, undefined],
        ] as const
      ).map(([label, field]) => ({ label, page: 'main', ...(field && { field }) }));
    },

    page: {
      page,
      fields: {
        name: ({ locale, value }) => updateProfile(locale, 'name', value),
        email: ({ locale, value }) => updateProfile(locale, 'email', value),
        locale: ({ value }) => prefer({ locale: value as Locale }),
        notifications: ({ value }) =>
          prefer({ notifications: value as 'important' | 'all' | 'none' }),
        'compact-rows': ({ value }) => prefer({ compactRows: value === true }),
        'reduced-motion': ({ value }) => prefer({ reducedMotion: value === true }),
      },
    } satisfies SettingsDefinition['pages'][string],

    actions: {
      'change-password': async ({ locale, input }) => {
        const words = WORDS[locale];
        if (input.next !== input.confirm) throw new FieldError({ confirm: words.mismatch });
        try {
          await accountService.changePassword(
            id,
            { currentPassword: String(input.current), newPassword: String(input.next) },
            sessionToken,
          );
        } catch (error) {
          if (error instanceof HTTPException && error.status === 403) {
            throw new FieldError({ current: words.wrongPassword });
          }
          throw error;
        }
        return { message: words.passwordChanged };
      },
      export: ({ locale }) => {
        const words = WORDS[locale];
        if (exportService.running(id)) {
          throw new HTTPException(409, { message: words.exportRunning });
        }
        return { message: words.exportStarted, open: CORE_WEB_API_PATHS.accountExport };
      },
      'sign-out': () => {
        devices.signOutCurrent(sessionToken);
        return { open: '/sign-in' };
      },
      'delete-account': {
        password: true,
        run: () => {
          accountService.delete(id);
          return { open: '/sign-in' };
        },
      },
    } satisfies SettingsDefinition['actions'],
  };
}
