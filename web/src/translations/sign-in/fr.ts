import type { signIn as en } from './en';

export const signIn: typeof en = {
  errors: {
    emailMissing: 'Saisissez votre adresse',
    emailInvalid: 'Saisissez une adresse valide',
    passwordMissing: 'Saisissez votre mot de passe',
    nameMissing: 'Saisissez votre nom',
    incorrect: 'Adresse ou mot de passe incorrect.',
    passwordShort: 'Au moins 10 caractères. Une petite phrase convient bien',
    tooManyTries: (minutes) =>
      `Trop d’essais. Attendez ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`,
    silent: 'Ismou ne répond pas. Réessayer',
    emailTaken: 'Cette adresse a déjà un compte',
  },
  busy: 'Un instant…',
  capsLock: 'Verr. Maj est activé',
  name: 'Nom',
  firstName: 'Prénom',
  email: 'Adresse e-mail',
  password: 'Mot de passe',
  signIn: {
    title: 'Heureux de vous revoir',
    action: 'Se connecter',
    forgot: 'Mot de passe oublié ?',
    forgotAnswer: 'Demandez un nouveau lien à votre administrateur.',
    create: 'Créez votre compte',
  },
  register: {
    haveAccount: 'J’ai déjà un compte',
    setup: {
      title: 'Bienvenue dans Ismou',
      sentence: 'Créez le premier compte. Il administrera ce serveur.',
      action: 'Continuer',
    },
    open: {
      title: 'Créez votre compte',
      sentence: 'Il suffit d’un nom, d’une adresse et d’un mot de passe.',
      action: 'Créer mon compte',
    },
    invited: {
      title: (name) => (name ? `Bienvenue, ${name}` : 'Bienvenue'),
      sentence: (inviter) =>
        inviter
          ? `${inviter} vous invite dans Ismou. Choisissez un mot de passe pour commencer.`
          : 'Vous êtes invité dans Ismou. Choisissez un mot de passe pour commencer.',
      thisAddress: 'Cette invitation est pour cette adresse.',
      action: 'Créer mon compte',
    },
    expired: {
      title: 'Cette invitation ne marche plus',
      sentence:
        'Elle a déjà servi ou a expiré. Demandez-en une autre à la personne qui vous a invité.',
    },
    closed: {
      title: 'On s’inscrit sur invitation',
      sentence: 'Demandez un lien à un administrateur de ce serveur.',
    },
  },
  reset: {
    title: 'Choisissez un nouveau mot de passe',
    sentence: (email) => `Pour ${email}. Vos appareils seront déconnectés.`,
    action: 'Enregistrer et se connecter',
    expiredTitle: 'Ce lien ne marche plus',
    expiredSentence:
      'Il dure une heure et ne sert qu’une fois. Demandez-en un autre à votre administrateur.',
    signIn: 'Se connecter',
  },
  setup: {
    artemis: {
      title: 'Préparer Artemis',
      sentence:
        'Artemis a besoin de la clé API d’un fournisseur d’IA. Sans elle, elle reste hors service, mais la recherche marche.',
      provider: 'Fournisseur',
      key: 'Clé API',
      later: 'Plus tard',
      missing: 'Collez votre clé API, ou choisissez « Plus tard »',
      action: 'Continuer',
    },
    apps: {
      title: 'Choisissez vos apps',
      sentence: 'Vous pourrez en ajouter ou en retirer à tout moment.',
      action: 'Commencer',
    },
  },
  consent: {
    wants: (app) => `${app} demande l’accès à votre compte`,
    needsMore: (app) => `${app} demande plus de droits`,
    onDevice: (device, address) => `Sur ${device} · ${address}`,
    usesApps: 'Elle utilise ces apps',
    alreadyAllowed: 'Déjà autorisé',
    signedInAs: (name) => `Connecté en tant que ${name}`,
    anotherAccount: 'Changer de compte',
    deny: 'Refuser',
    allow: 'Autoriser',
    allowed: (app) => `${app} a maintenant accès`,
    denied: (app) => `Accès refusé. Rien n’a été partagé avec ${app}`,
    failed: 'Votre réponse n’a pas été enregistrée. Réessayez.',
    expiredTitle: 'Cette demande a expiré',
    expiredText: 'Recommencez depuis l’app. Aucun accès n’a été donné.',
    back: 'Retour à Ismou',
  },
  arrival: {
    welcomeBack: (name) => `Heureux de vous revoir, ${name}`,
    accountReady: 'Votre compte est prêt',
    welcome: (name) => `Bienvenue dans Ismou, ${name}`,
    serverReady: 'Votre serveur est prêt',
  },
};
