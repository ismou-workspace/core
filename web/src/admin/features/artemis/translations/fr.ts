import type { Translation } from '@ismou-workspace/translations';
import type { ArtemisSettingsMessages } from './en';

export const fr: Translation<ArtemisSettingsMessages> = {
  settings: {
    providers: {
      title: 'Fournisseurs',
      description:
        'Les services externes utilisés par Artemis, pour tous les utilisateurs. Seuls les administrateurs peuvent les voir et les configurer.',
      loadFailed: 'Les fournisseurs n’ont pas pu être chargés',
      emptyTitle: 'Aucun fournisseur',
      emptyDescription:
        'Ajoutez-en un avec sa clé API : Artemis a besoin d’un fournisseur de modèles pour répondre.',
      add: 'Ajouter un fournisseur',
      addDescription: 'Chaque fournisseur apporte ses fonctionnalités.',
      allAdded: 'Tous les fournisseurs sont configurés.',
      back: 'Revenir aux fournisseurs',
      names: {
        melious: 'Melious',
        mistral: 'Mistral AI',
        brave: 'Brave Search',
        openai: 'OpenAI',
        exa: 'Exa',
        typesafe: 'TypeSafe AI',
        anthropic: 'Anthropic',
        dormice: 'Dormice',
      },
      removeDescriptions: {
        melious:
          'Les conversations qui utilisent un modèle Melious ne répondront plus, et sa recherche web s’arrêtera, tant qu’il n’aura pas été reconfiguré.',
        mistral:
          'Les conversations qui utilisent un modèle Mistral ne répondront plus tant qu’il n’aura pas été reconfiguré.',
        brave: 'Les réponses n’afficheront plus d’images ni de produits.',
        openai:
          'Artemis ne pourra plus générer d’images ni transcrire en direct, et les conversations qui utilisent un modèle OpenAI ne répondront plus.',
        exa: 'Artemis ne cherchera plus sur le web avec Exa.',
        typesafe: 'Le niveau de raisonnement ne sera plus choisi automatiquement.',
        anthropic:
          'Les conversations qui utilisent un modèle Claude ne répondront plus tant qu’il n’aura pas été reconfiguré.',
        dormice:
          'Les ordinateurs ne fonctionneront plus, et les skills avec eux. Les sandboxes restent sur le serveur Dormice.',
      },
      keyDescriptions: {
        melious: 'Sa clé API, depuis votre compte Melious.',
        mistral: 'Sa clé API, depuis votre compte Mistral AI.',
        brave:
          'Jusqu’à trois clés sont utilisées à tour de rôle : l’erreur de crédit n’apparaît que lorsqu’elles sont toutes épuisées.',
        openai: 'Sa clé API, depuis votre compte OpenAI.',
        exa: 'Sa clé API, depuis votre compte Exa.',
        typesafe:
          'Sa clé API, depuis la console TypeSafe AI. Son modèle de décision, Jev, peut alors choisir le niveau de raisonnement à chaque message.',
        anthropic: 'Sa clé API, depuis votre compte Claude Console.',
        dormice: 'L’adresse de votre serveur Dormice et son jeton d’API.',
      },
      key: 'Clé API',
      address: 'Adresse du serveur',
      region: {
        label: (name: string) => `Lieu d’exécution de ${name}`,
        auto: 'Auto',
        eu: 'Europe',
        us: 'États-Unis',
        price: (factor: number) => `Prix ×${String(factor).replace('.', ',')}`,
      },
      keyTooShort: (length: number) => `Au moins ${length} caractères.`,
      options: (name: string) => `Gérer ${name}`,
      replaceKey: 'Remplacer la clé',
      addKey: 'Ajouter une clé',
      removeKey: (keyHint: string) => `Retirer la clé qui se termine par ${keyHint}`,
      remove: 'Retirer le fournisseur',
      keyRemoveFailed: 'La clé n’a pas pu être retirée',
      saved: (name: string) => `${name} enregistré`,
      saveFailed: 'Le fournisseur n’a pas pu être enregistré',
      removeTitle: (name: string) => `Retirer ${name} ?`,
      removeKeys: (count: number) =>
        count === 1 ? 'Sa clé sera retirée.' : `Les ${count} clés seront retirées.`,
      removeFailed: 'Le fournisseur n’a pas pu être retiré',
    },
    features: {
      title: 'Fonctionnalités',
      description: 'Quel fournisseur fait quoi, parmi ceux configurés ci-dessus.',
      loadFailed: 'Les fonctionnalités n’ont pas pu être chargées',
      none: 'Aucun fournisseur',
      builtin: 'Intégrée au modèle',
      saved: 'Choix enregistré',
      saveFailed: 'Le choix n’a pas pu être enregistré',
      levels: {
        none: 'Aucun',
        low: 'Faible',
        medium: 'Moyen',
        high: 'Élevé',
        xhigh: 'Très élevé',
        max: 'Maximal',
        auto: 'Auto - Jev - Typesafe AI',
      },
      names: {
        chat: 'Réponses',
        reasoning: 'Raisonnement',
        dictation: 'Dictée',
        images: 'Génération d’images',
        visuals: 'Images et produits',
        webSearch: 'Recherche web',
        sandbox: 'Ordinateur et skills',
      },
      descriptions: {
        chat: 'Le modèle des nouvelles conversations. Une conversation garde celui avec lequel elle a commencé.',
        reasoning: 'Combien le modèle réfléchit avant de répondre, retenu pour chaque modèle.',
        dictation: 'OpenAI écrit pendant que vous parlez ; Melious une fois que vous avez fini.',
        images: 'La génération et la retouche d’images.',
        visuals: 'Les images et produits trouvés sur le web.',
        webSearch:
          'Chercher et lire le web. Intégrée : celle du modèle, quand il en a une ; sinon Brave ou Exa.',
        sandbox: 'Une sandbox permanente par personne, et les skills qu’elle garde.',
      },
      price: (price: { currency: string; input: number; output: number }) =>
        `${price.input} / ${price.output} ${price.currency} par million de tokens (entrée / sortie)`,
    },
  },
};
