import type { SettingsCall, SettingsDefinition } from '@ismou-workspace/app-server';
import type { Locale, SettingsListItem, SettingsPage } from '@ismou-workspace/contracts';
import { HTTPException } from 'hono/http-exception';
import type { Device, DeviceService } from '../../sessions/device.service';
import { type Asking, ago } from './settings-kit';

export interface DevicesPageOptions {
  devices: Pick<DeviceService, 'list' | 'signOut' | 'undoSignOut' | 'signOutOthers'>;
}

const WORDS = {
  en: {
    title: 'Devices',
    unknownBrowser: 'Unknown browser',
    browserOn: (browser: string, system: string | null) =>
      system ? `${browser} on ${system}` : browser,
    activeNow: 'Active now',
    lastActive: (when: string) => `Last active ${when}`,
    thisDevice: 'This device',
    signOut: 'Sign out',
    signedOut: (name: string) => `${name} signed out`,
    signOutTitle: (name: string) => `Sign out ${name}?`,
    signOutText: "To use it again, you'll sign in on it.",
    others: 'Sign out all other devices',
    othersTitle: 'Not sure about a device? Sign out all other devices',
    othersText: "They'll need your password to sign in again",
    othersDone: 'All other devices signed out',
    gone: "It can't be brought back any more.",
  },
  fr: {
    title: 'Appareils',
    unknownBrowser: 'Navigateur inconnu',
    browserOn: (browser: string, system: string | null) =>
      system ? `${browser} sur ${system}` : browser,
    activeNow: 'Actif maintenant',
    lastActive: (when: string) => `Dernière activité ${when}`,
    thisDevice: 'Cet appareil',
    signOut: 'Déconnecter',
    signedOut: (name: string) => `${name} déconnecté`,
    signOutTitle: (name: string) => `Déconnecter ${name} ?`,
    signOutText: "Il faudra s'y reconnecter pour l'utiliser.",
    others: 'Déconnecter tous les autres',
    othersTitle: 'Un doute sur un appareil ? Déconnecter tous les autres',
    othersText: 'Il leur faudra votre mot de passe pour revenir',
    othersDone: 'Tous les autres appareils sont déconnectés',
    gone: "Il n'est plus possible de le reconnecter.",
  },
} satisfies Record<Locale, unknown>;

/** A browser is "active" for as long as its last request was noted this recently. */
const ACTIVE_MS = 60 * 60 * 1000;

const nameOf = (device: Device, locale: Locale) =>
  device.kind === 'native'
    ? device.name
    : WORDS[locale].browserOn(device.browser ?? WORDS[locale].unknownBrowser, device.system);

/** Where the account is signed in, each device to sign out. */
export function devicesPage({ devices }: DevicesPageOptions, { current, sessionToken }: Asking) {
  const { id: accountId } = current.account;

  function itemOf(device: Device, { locale }: SettingsCall): SettingsListItem {
    const words = WORDS[locale];
    const name = nameOf(device, locale);
    const current = device.kind === 'browser' && device.current;
    const active = Date.now() - device.lastSeenAt.getTime() < ACTIVE_MS;
    return {
      id: device.id,
      title: name,
      description: active ? words.activeNow : words.lastActive(ago(device.lastSeenAt, { locale })),
      media: { icon: device.kind === 'native' ? 'device-mobile' : 'desktop' },
      ...(current && { status: { tone: 'info', label: words.thisDevice } }),
      ...(!current && {
        actions: [
          {
            id: 'sign-out-device',
            label: words.signOut,
            icon: 'sign-out',
            // A grant can't come back: a browser can, for a moment.
            ...(device.kind === 'native' && {
              confirm: {
                title: words.signOutTitle(name),
                text: words.signOutText,
                label: words.signOut,
              },
            }),
          },
        ],
      }),
    };
  }

  function page(call: SettingsCall): SettingsPage {
    const words = WORDS[call.locale];
    const signedIn = devices.list(accountId, sessionToken);
    return {
      title: words.title,
      blocks: [
        { block: 'list', id: 'devices', items: signedIn.map((device) => itemOf(device, call)) },
      ],
      ...(signedIn.length > 1 && {
        actions: [
          {
            id: 'sign-out-others',
            label: words.others,
            icon: 'sign-out',
            tone: 'danger',
            confirm: { title: words.othersTitle, text: words.othersText, label: words.others },
          },
        ],
      }),
    };
  }

  return {
    entries: (locale: Locale) => [{ label: WORDS[locale].title, page: 'devices' }],

    page: { page } satisfies SettingsDefinition['pages'][string],

    actions: {
      'sign-out-device': ({ locale, item = '' }) => {
        const device = devices.list(accountId, sessionToken).find(({ id }) => id === item);
        if (!device || (device.kind === 'browser' && device.current)) {
          throw new HTTPException(404, { message: 'Not found.' });
        }
        devices.signOut(accountId, item);
        return {
          message: WORDS[locale].signedOut(nameOf(device, locale)),
          ...(device.kind === 'browser' && {
            undo: {
              action: 'restore-device',
              call: { in: { list: 'devices', item }, input: {} },
            },
          }),
        };
      },
      'restore-device': ({ locale, item = '' }) => {
        if (!devices.undoSignOut(accountId, item)) {
          throw new HTTPException(409, { message: WORDS[locale].gone });
        }
        return {};
      },
      'sign-out-others': ({ locale }) => {
        devices.signOutOthers(accountId, sessionToken);
        return { message: WORDS[locale].othersDone };
      },
    } satisfies SettingsDefinition['actions'],
  };
}
