import type { Locale } from '@ismou-workspace/contracts';

export interface CommandWords {
  label: string;
  keywords: string[];
}

const words = (label: string, ...keywords: string[]): CommandWords => ({ label, keywords });

interface CoreCommandWords {
  goTo: (app: string) => CommandWords;
  appSettings: (app: string) => CommandWords;
  accountSettings: CommandWords;
  sources: CommandWords;
  admin: CommandWords;
  compactRows: CommandWords;
  shortcuts: CommandWords;
  signOut: CommandWords;
}

/** The words of the commands the core makes itself. */
export const COMMAND_WORDS: Record<Locale, CoreCommandWords> = {
  en: {
    goTo: (app) => words(`Go to ${app}`, 'open'),
    appSettings: (app) => words(`${app} settings`, 'preferences'),
    accountSettings: words('Account settings', 'preferences', 'password', 'profile'),
    sources: words('Sources', 'storage', 'connections'),
    admin: words('Admin', 'administration', 'people', 'apps'),
    compactRows: words('Compact rows', 'density'),
    shortcuts: words('Keyboard shortcuts', 'keys', 'help'),
    signOut: words('Sign out', 'log out'),
  },
  fr: {
    goTo: (app) => words(`Aller à ${app}`, 'ouvrir'),
    appSettings: (app) => words(`Réglages de ${app}`, 'préférences'),
    accountSettings: words('Réglages du compte', 'préférences', 'mot de passe', 'profil'),
    sources: words('Sources', 'stockage', 'connexions'),
    admin: words('Administration', 'personnes', 'applications'),
    compactRows: words('Lignes serrées', 'densité'),
    shortcuts: words('Raccourcis clavier', 'touches', 'aide'),
    signOut: words('Se déconnecter', 'déconnexion'),
  },
};
