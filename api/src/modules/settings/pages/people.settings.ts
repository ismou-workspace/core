import type {
  SettingsCall,
  SettingsDefinition,
  SettingsListQuery,
} from '@ismou-workspace/app-server';
import {
  ADMIN_PERMISSIONS,
  type AdminPermission,
  isAdminPermission,
  type Locale,
  type SettingsAction,
  type SettingsBlock,
  type SettingsListItem,
  type SettingsListPage,
  type SettingsPage,
  type SettingsValues,
} from '@ismou-workspace/contracts';
import {
  type AccountWithPermissions,
  type Invitation,
  InvitationInputSchema,
} from '@ismou-workspace/core-contracts';
import { FieldError } from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import type { AccountService } from '../../accounts/account.service';
import type { AppService } from '../../apps/app.service';
import type { PasswordResetService } from '../../password-resets/password-reset.service';
import type { SignUpService } from '../../sign-up/sign-up.service';
import { type Asking, onDay, rightsOf } from './settings-kit';

export interface PeoplePageOptions {
  accountService: Pick<
    AccountService,
    'list' | 'getWithPermissions' | 'findWithPermissions' | 'updatePermissions'
  >;
  signUpService: Pick<SignUpService, 'setting' | 'setOpen' | 'list' | 'create' | 'revoke'>;
  passwordResets: Pick<PasswordResetService, 'create'>;
  appService: Pick<AppService, 'list'>;
}

const PEOPLE_PAGE_SIZE = 50;
/** As many people as the overview names, for the bar to find. */
const MAX_PEOPLE_ENTRIES = 300;

/** The field of each administration permission in the form. */
const FIELDS: Record<AdminPermission, string> = {
  'admin:accounts:read': 'accounts-read',
  'admin:accounts:write': 'accounts-write',
  'admin:apps:read': 'apps-read',
  'admin:apps:write': 'apps-write',
  'admin:logs:read': 'logs-read',
};

const WORDS = {
  en: {
    title: 'People',
    search: 'Name or email',
    noMatch: 'No one matches',
    all: 'All permissions',
    nothing: 'Only their own data',
    you: 'You',
    count: (count: number) => (count === 1 ? '1 person' : `${count} people`),
    expires: (when: string) => `Expires ${when}`,
    permissionsOf: 'Permissions',
    ownPermissions: 'Only another administrator can change your permissions',
    permissions: {
      'admin:accounts:read': ['View people', 'See who has an account and what they can do'],
      'admin:accounts:write': ['Manage people', 'Invite people and change their permissions'],
      'admin:apps:read': ['View apps', 'See which apps are running and what they can do'],
      'admin:apps:write': ['Manage apps', 'Add, update and remove apps'],
      'admin:logs:read': ['View the activity log', 'See who did what, and in which app'],
    },
    save: 'Save',
    updated: (name: string) => `Permissions updated for ${name}`,
    lastGuardian: 'At least one person must be able to manage people.',
    reset: 'Send a new password link',
    resetText: (name: string) => `${name} chooses a new password with it. It works for one hour.`,
    above: (name: string) => `You need every permission ${name} has to do this.`,
    notYours: 'You need this permission to give it',
    resetTitle: 'New password link',
    resetReveal: 'Copy it now, because it’s only shown once.',
    signUp: 'Sign-up',
    open: 'Anyone can create an account',
    openHint: 'Anyone who knows your server’s address can sign up',
    closedNotice: 'Invitations aren’t needed while anyone can sign up.',
    invitations: 'Invitations',
    noInvitations: 'No invitations yet',
    invite: 'Invite someone',
    inviteText: 'With a single-use link',
    firstName: 'First name',
    email: 'Email (optional)',
    emailHint: 'Only this address will be able to use the link.',
    days: 'Valid for',
    day: (count: number) => (count === 1 ? '1 day' : `${count} days`),
    createLink: 'Create link',
    linkTitle: 'Your invitation link',
    linkText: 'Copy it now, because it’s only shown once.',
    sendByEmail: 'Send by email',
    subject: 'Your Ismou invitation',
    body: (name: string | null, url: string, date: string) =>
      `Hello${name ? ` ${name}` : ''}, here is your link to join Ismou: ${url}. It works until ${date}.`,
    pending: 'Pending',
    used: (name: string) => `Used by ${name}`,
    usedByGone: 'Used',
    expired: 'Expired',
    anyone: 'Invitation',
    cancel: 'Cancel',
    cancelTitle: 'Cancel this invitation?',
    cancelText: 'Its link will stop working immediately.',
    cancelConfirm: 'Cancel invitation',
  },
  fr: {
    title: 'Personnes',
    search: 'Nom ou adresse',
    noMatch: 'Personne ne correspond',
    all: 'Tous les droits',
    nothing: 'Seulement ses données',
    you: 'Vous',
    count: (count: number) => (count === 1 ? '1 personne' : `${count} personnes`),
    expires: (when: string) => `Expire le ${when}`,
    permissionsOf: 'Droits',
    ownPermissions: 'Seul un autre administrateur peut changer vos droits',
    permissions: {
      'admin:accounts:read': [
        'Voir les personnes',
        'Savoir qui a un compte et ce que chacun peut faire',
      ],
      'admin:accounts:write': ['Gérer les personnes', 'Inviter et changer les droits'],
      'admin:apps:read': [
        'Voir les apps',
        'Savoir lesquelles tournent et ce qu’elles peuvent faire',
      ],
      'admin:apps:write': ['Gérer les apps', 'Ajouter, mettre à jour et retirer des apps'],
      'admin:logs:read': ['Voir le journal', 'Savoir qui a fait quoi, et dans quelle app'],
    },
    save: 'Enregistrer',
    updated: (name: string) => `Droits de ${name} mis à jour`,
    lastGuardian: 'Au moins une personne doit pouvoir gérer les comptes.',
    reset: 'Créer un lien de nouveau mot de passe',
    resetText: (name: string) => `${name} s’en sert pour en choisir un autre. Il marche une heure.`,
    above: (name: string) => `Il vous faut tous les droits de ${name} pour cela.`,
    notYours: 'Il faut avoir ce droit pour le donner',
    resetTitle: 'Lien de nouveau mot de passe',
    resetReveal: 'Copiez-le maintenant : il ne sera plus montré.',
    signUp: 'Inscription',
    open: 'Tout le monde peut créer un compte',
    openHint: 'Il suffit de connaître l’adresse de votre serveur',
    closedNotice: 'Les invitations sont inutiles tant que tout le monde peut s’inscrire.',
    invitations: 'Invitations',
    noInvitations: 'Aucune invitation',
    invite: 'Inviter quelqu’un',
    inviteText: 'Avec un lien à usage unique',
    firstName: 'Prénom',
    email: 'Adresse (facultatif)',
    emailHint: 'Seule cette adresse pourra utiliser le lien.',
    days: 'Valable',
    day: (count: number) => (count === 1 ? '1 jour' : `${count} jours`),
    createLink: 'Créer le lien',
    linkTitle: 'Votre lien d’invitation',
    linkText: 'Copiez-le maintenant : il ne sera plus montré.',
    sendByEmail: 'Envoyer par e-mail',
    subject: 'Votre invitation à Ismou',
    body: (name: string | null, url: string, date: string) =>
      `Bonjour${name ? ` ${name}` : ''}, voici votre lien pour rejoindre Ismou : ${url}. Il est valable jusqu’au ${date}.`,
    pending: 'En attente',
    used: (name: string) => `Utilisée par ${name}`,
    usedByGone: 'Utilisée',
    expired: 'Expirée',
    anyone: 'Invitation',
    cancel: 'Annuler',
    cancelTitle: 'Annuler cette invitation ?',
    cancelText: 'Son lien cessera de marcher tout de suite.',
    cancelConfirm: 'Annuler l’invitation',
  },
} satisfies Record<Locale, unknown>;

const adminPermissionsOf = ({ permissions }: AccountWithPermissions) =>
  permissions.filter(isAdminPermission);

/** Who has an account, what each may do, and how people get one. */
export function peoplePage(
  { accountService, signUpService, passwordResets, appService }: PeoplePageOptions,
  asking: Asking,
) {
  const { id: myId } = asking.current.account;
  const rights = rightsOf(asking, 'admin:accounts:read', 'admin:accounts:write');

  function summaryOf(person: AccountWithPermissions, locale: Locale) {
    const words = WORDS[locale];
    const held = adminPermissionsOf(person);
    if (held.length === ADMIN_PERMISSIONS.length) return words.all;
    return held.length
      ? held.map((permission) => words.permissions[permission][0]).join(', ')
      : words.nothing;
  }

  /** Whether `person` has an administration permission whoever asks lacks. */
  function isAbove(person: AccountWithPermissions) {
    const mine = adminPermissionsOf(asking.current);
    return adminPermissionsOf(person).some((permission) => !mine.includes(permission));
  }

  function permissionsAction(person: AccountWithPermissions, locale: Locale): SettingsAction {
    const words = WORDS[locale];
    const held = adminPermissionsOf(person);
    const mine = adminPermissionsOf(asking.current);
    return {
      id: 'permissions',
      label: words.permissionsOf,
      icon: 'shield-check',
      ...(isAbove(person) && { disabled: words.above(person.account.name) }),
      ...(person.account.id === myId && { disabled: words.ownPermissions }),
      form: {
        title: `${words.permissionsOf}: ${person.account.name}`,
        submit: words.save,
        blocks: [
          {
            block: 'section',
            fields: ADMIN_PERMISSIONS.map((permission) => ({
              kind: 'toggle' as const,
              id: FIELDS[permission],
              label: words.permissions[permission][0] as string,
              hint: words.permissions[permission][1],
              value: held.includes(permission),
              ...(!mine.includes(permission) && { disabled: words.notYours }),
            })),
          },
        ],
      },
    };
  }

  function resetAction(person: AccountWithPermissions, locale: Locale): SettingsAction {
    const words = WORDS[locale];
    const { name } = person.account;
    return {
      id: 'reset-password',
      label: words.reset,
      icon: 'key',
      ...(isAbove(person) && { disabled: words.above(name) }),
      confirm: { title: words.reset, text: words.resetText(name), label: words.reset },
    };
  }

  function personItem(person: AccountWithPermissions, locale: Locale): SettingsListItem {
    const { id, name, email } = person.account;
    return {
      id,
      title: name,
      description: `${email} · ${summaryOf(person, locale)}`,
      media: { account: id },
      ...(id === myId && { status: { tone: 'neutral', label: WORDS[locale].you } }),
      // Nobody changes their own permissions or password from here: their row has no action.
      ...(rights.writes &&
        id !== myId && {
          actions: [permissionsAction(person, locale), resetAction(person, locale)],
        }),
    };
  }

  function peopleList({
    locale,
    query,
    cursor,
  }: SettingsCall & SettingsListQuery): SettingsListPage {
    rights.requireRead();
    const wanted = query?.trim().toLocaleLowerCase();
    const people = accountService
      .list()
      .filter(
        ({ account }) =>
          !wanted || `${account.name} ${account.email}`.toLocaleLowerCase().includes(wanted),
      );
    const start = Number(cursor) || 0;
    const end = start + PEOPLE_PAGE_SIZE;
    return {
      items: people.slice(start, end).map((person) => personItem(person, locale)),
      ...(end < people.length && { cursor: String(end) }),
    };
  }

  function invitationItem(invitation: Invitation, locale: Locale): SettingsListItem {
    const words = WORDS[locale];
    const usedBy = invitation.usedBy?.name;
    const when = onDay(new Date(invitation.expiresAt), locale);
    const status = {
      pending: { tone: 'warning', label: words.pending },
      used: { tone: 'success', label: words.usedByGone },
      expired: { tone: 'neutral', label: words.expired },
    } as const;
    return {
      id: invitation.id,
      title: invitation.name ?? invitation.email ?? words.anyone,
      description:
        invitation.state === 'pending'
          ? words.expires(when)
          : invitation.state === 'used'
            ? (usedBy && words.used(usedBy)) || undefined
            : when,
      status: status[invitation.state],
      media: { icon: 'envelope-simple' },
      ...(rights.writes &&
        invitation.state !== 'used' && {
          actions: [
            {
              id: 'cancel-invitation',
              label: words.cancel,
              confirm: {
                title: words.cancelTitle,
                text: words.cancelText,
                label: words.cancelConfirm,
              },
            },
          ],
        }),
    };
  }

  function inviteAction(locale: Locale): SettingsAction {
    const words = WORDS[locale];
    return {
      id: 'invite',
      label: words.invite,
      icon: 'user-plus',
      form: {
        title: words.invite,
        text: words.inviteText,
        submit: words.createLink,
        blocks: [
          {
            block: 'section',
            fields: [
              { kind: 'text', id: 'name', label: words.firstName, value: '', maxLength: 120 },
              {
                kind: 'text',
                id: 'email',
                label: words.email,
                hint: words.emailHint,
                value: '',
                format: 'email',
              },
              {
                kind: 'choice',
                id: 'days',
                label: words.days,
                value: '7',
                options: [1, 7, 30].map((days) => ({
                  value: String(days),
                  label: words.day(days),
                })),
              },
            ],
          },
        ],
      },
    };
  }

  function invitationsBlock(locale: Locale): SettingsBlock {
    const words = WORDS[locale];
    if (signUpService.setting().open) {
      return { block: 'notice', tone: 'info', title: words.closedNotice };
    }
    return {
      block: 'list',
      id: 'invitations',
      title: words.invitations,
      items: signUpService.list().invitations.map((each) => invitationItem(each, locale)),
      empty: { title: words.noInvitations },
      ...(rights.writes && { actions: [inviteAction(locale)] }),
    };
  }

  function page(call: SettingsCall): SettingsPage {
    rights.requireRead();
    const { locale } = call;
    const words = WORDS[locale];
    const { open } = signUpService.setting();
    return {
      title: words.title,
      blocks: [
        {
          block: 'list',
          id: 'people',
          title: words.count(accountService.list().length),
          search: true,
          empty: { title: words.noMatch },
          ...peopleList(call),
        },
        {
          block: 'section',
          title: words.signUp,
          fields: [
            {
              kind: 'toggle',
              id: 'sign-up-open',
              label: words.open,
              hint: words.openHint,
              value: open,
              ...(!rights.writes && { disabled: words.ownPermissions }),
            },
          ],
        },
        invitationsBlock(locale),
      ],
    };
  }

  function setPermissions(item: string, locale: Locale, input: SettingsValues) {
    rights.requireWrite();
    const words = WORDS[locale];
    const person = accountService.getWithPermissions(item);
    const held = adminPermissionsOf(person);
    const wanted = ADMIN_PERMISSIONS.filter((permission) => {
      const value = input[FIELDS[permission]];
      return value === undefined ? held.includes(permission) : value === true;
    });
    try {
      accountService.updatePermissions(item, wanted, myId);
    } catch (error) {
      if (error instanceof HTTPException && error.status === 409) {
        throw new HTTPException(409, { message: words.lastGuardian });
      }
      throw error;
    }
    return { message: words.updated(person.account.name) };
  }

  return {
    entries(locale: Locale) {
      const words = WORDS[locale];
      return [
        { label: words.title, page: 'people' },
        { label: words.open, page: 'people', field: 'sign-up-open' },
        ...accountService
          .list()
          .slice(0, MAX_PEOPLE_ENTRIES)
          .map(({ account }) => ({
            label: account.name,
            keywords: [account.email],
            page: 'people',
          })),
      ];
    },

    page: {
      page,
      fields: {
        'sign-up-open': ({ value }) => {
          rights.requireWrite();
          signUpService.setOpen(value === true, myId);
        },
      },
      lists: {
        people: peopleList,
      },
    } satisfies SettingsDefinition['pages'][string],

    actions: {
      permissions: {
        password: true,
        run: ({ locale, item = '', input }) => setPermissions(item, locale, input),
      },
      'reset-password': ({ locale, item = '' }) => {
        rights.requireWrite();
        const words = WORDS[locale];
        const { url } = passwordResets.create(item, myId);
        return {
          reveal: { title: words.resetTitle, text: words.resetReveal, value: url },
        };
      },
      invite: ({ locale, input }) => {
        rights.requireWrite();
        const words = WORDS[locale];
        const parsed = InvitationInputSchema.safeParse({
          name: input.name || undefined,
          email: input.email || undefined,
          expiresInDays: Number(input.days ?? '7'),
        });
        if (!parsed.success) {
          throw new FieldError(
            Object.fromEntries(
              parsed.error.issues.map(({ path, message }) => [
                path[0] === 'expiresInDays' ? 'days' : String(path[0]),
                message,
              ]),
            ),
          );
        }
        const { url, invitation } = signUpService.create(parsed.data, myId);
        const opensMail = appService.list().some(({ opens }) => opens.mailto);
        const body = words.body(
          invitation.name,
          url,
          onDay(new Date(invitation.expiresAt), locale),
        );
        const mailto = `mailto:${encodeURIComponent(invitation.email ?? '')}?subject=${encodeURIComponent(words.subject)}&body=${encodeURIComponent(body)}`;
        return {
          reveal: {
            title: words.linkTitle,
            text: words.linkText,
            value: url,
            ...(opensMail && {
              actions: [
                {
                  id: 'send-invitation',
                  label: words.sendByEmail,
                  to: { path: `/open?url=${encodeURIComponent(mailto)}` },
                },
              ],
            }),
          },
        };
      },
      'cancel-invitation': ({ item = '' }) => {
        rights.requireWrite();
        signUpService.revoke(item, myId);
        return {};
      },
    } satisfies SettingsDefinition['actions'],
  };
}
