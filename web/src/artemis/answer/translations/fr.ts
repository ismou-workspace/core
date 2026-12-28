import type { AnswerMessages } from './en';

export const fr: AnswerMessages = {
  more: (count) => `+${count} autres`,
  findingImages: 'Recherche d’images',
  drawingChart: 'Tracé du graphique',
  cardGone: 'N’existe plus',
  cardNoAccess: 'Vous n’y avez plus accès',
  approval: {
    in: (type, app) => `${type} dans ${app}`,
    to: (recipients: string) => `À ${recipients}`,
    change: { title: (name) => `Modifier « ${name} » ?`, verb: 'Modifier' },
    add: { title: (name) => `Ajouter « ${name} » ?`, verb: 'Ajouter' },
    trash: {
      title: (name) => `Mettre « ${name} » à la corbeille ?`,
      verb: 'Mettre à la corbeille',
    },
    send: { title: (name) => `Envoyer « ${name} » ?`, verb: 'Envoyer' },
    invite: { title: (name) => `Inviter à « ${name} » ?`, verb: 'Inviter' },
    share: { title: (name) => `Partager « ${name} » ?`, verb: 'Partager' },
    destroy: { title: (name) => `Supprimer « ${name} » définitivement ?`, verb: 'Supprimer' },
    expires: 'Sans réponse d’ici 10 minutes, rien ne change.',
    notSent: 'Votre réponse n’a pas pu être envoyée. Réessayez.',
    empty: 'Vide',
  },
  undoRefused: 'Ce n’est plus annulable',
  panel: {
    help: 'Je peux t’aider ? Par exemple :',
    withThis: 'Qu’est-ce que tu veux en faire ?',
    stop: 'Arrêter',
    stopped: 'Arrêtée.',
    again: 'Redemander',
    continue: 'Continuer dans Artemis',
    signedOut: 'Connecte-toi pour me parler.',
    signIn: 'Se connecter',
    pageClosed: 'La page est fermée',
    failed: 'Je n’ai pas pu répondre',
    tryAgain: 'Réessayer',
    passFound: (app, name) =>
      `${app} a trouvé « ${name} » sur cet appareil. Je ne vois pas le mot de passe, mais tu peux le copier.`,
    passLocked: (app) =>
      `${app} est verrouillé et ne peut pas chercher d’identifiant. Déverrouille-le, puis redemande-moi.`,
    unlock: (app) => `Déverrouiller ${app}`,
    open: 'Ouvrir',
    anyway: 'Demander quand même à Artemis',
  },
  errors: {
    'too-many-steps': 'Il y avait trop d’étapes. Redemande-moi pour continuer.',
    'too-long': 'Cette conversation est trop longue. Commences-en une autre.',
    declined: 'Le modèle que j’utilise refuse de répondre à ça.',
    provider: 'Mon fournisseur d’IA n’a pas répondu à temps.',
    timeout: 'Mon fournisseur d’IA n’a pas répondu à temps.',
    interrupted: 'Mon serveur a redémarré pendant ma réponse.',
    limit: 'La limite du mois est atteinte.',
    unknown: 'Quelque chose n’a pas marché.',
  },
  offline: {
    'no-key':
      'Je suis hors ligne : il me faut une clé API pour répondre. Je peux encore chercher pour toi.',
    provider:
      'Je suis hors ligne : mon fournisseur d’IA ne répond pas. Je peux encore chercher pour toi.',
    limit:
      'Je suis hors ligne jusqu’au mois prochain : la limite du mois est atteinte. Je peux encore chercher pour toi.',
    fix: 'Résoudre',
  },
  suggestions: {
    event: 'Qu’est-ce qui est prévu cette semaine ?',
    message: 'Qui attend une réponse ?',
    person: 'À qui le prochain anniversaire ?',
    file: 'Retrouve le dernier fichier que j’ai ajouté',
    note: 'Qu’est-ce que j’ai écrit en dernier ?',
    web: 'Quoi de neuf aujourd’hui ?',
    summarise: 'Résume',
    matters: 'Qu’est-ce qui compte le plus ?',
  },
};
