import type { bar as en } from './en';

export const bar: typeof en = {
  commands: 'Commandes',
  settings: 'Réglages',
  searching: (app) => `Recherche dans ${app}…`,
  failed: (app) => `${app} n’a pas répondu.`,
  retry: 'Réessayer',
  noResults: (text) => `Aucun résultat pour « ${text} »`,
  seeAll: (app) => `Tout voir dans ${app}`,
  unlock: (app) => `Déverrouillez ${app} pour y chercher`,
  artemisOffline: 'Artemis n’est pas disponible. La recherche fonctionne.',
  offline: 'Vous êtes hors ligne. La recherche a besoin d’une connexion.',
  signedOut: 'Connectez-vous pour chercher et demander à Artemis',
  signIn: 'Se connecter',
  signedIn: 'Vous êtes connecté. Vous pouvez fermer cette fenêtre.',
};
