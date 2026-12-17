import type { Translation } from '@ismou-workspace/translations';
import type { CoreMessages } from './en';

/** French puts a no-break space (U+00A0) before « : ; ! ? », inside « », and between a number and its unit. */
export const fr: Translation<CoreMessages> = {
  fields: {
    name: 'Nom',
    email: 'E-mail',
    password: 'Mot de passe',
    passwordHint: (minLength: number) => `Au moins ${minLength} caractères.`,
    errors: {
      name: 'Saisissez votre nom.',
      email: 'Saisissez une adresse e-mail valide.',
      password: 'Saisissez votre mot de passe.',
      passwordLength: (minLength: number) => `Utilisez au moins ${minLength} caractères.`,
    },
  },
  signIn: {
    slogan: 'Un seul mot de passe, et c’est tout.',
    signIn: {
      heading: 'Connexion',
      failed: 'Impossible de vous connecter',
      submit: 'Se connecter',
      noAccount: 'Pas encore de compte ?',
      register: 'Créez-en un',
    },
    consent: {
      slogan: 'Il nous faut votre accord.',
      heading: 'Autoriser cette application',
      loading: 'Chargement de ce que demande l’application',
      expired: 'Cette connexion a expiré : recommencez depuis l’application',
      asks: (name: string) => `${name} souhaite utiliser votre compte pour :`,
      stores: (app: string, plural: string) =>
        `${app} peut aussi stocker vos ${plural.toLocaleLowerCase('fr')}`,
      native: 'Installée sur vos appareils',
      callsApp: (client: string, app: string) =>
        `${client} fonctionne avec ${app}, qui souhaite utiliser votre compte pour :`,
      new: 'Nouveau',
      signedInAs: 'Connecté',
      allow: 'Autoriser',
      deny: 'Refuser',
      failed: 'Impossible de répondre à l’application',
    },
    register: {
      heading: 'Créez votre compte',
      failed: 'Impossible de créer votre compte',
      submit: 'Créer le compte',
      hasAccount: 'Vous avez déjà un compte ?',
      signIn: 'Connectez-vous',
      loading: 'Chargement de l’inscription',
      loadFailed: 'Impossible de charger l’inscription',
      invited: 'Vous êtes invité à rejoindre cet espace de travail.',
      invitedEmail: 'L’adresse à laquelle cette invitation est destinée.',
      setup: {
        slogan: 'Préparons votre espace de travail.',
        heading: 'Bienvenue dans Ismou Workspace',
        description:
          'Cet espace de travail n’a encore aucun compte : celui que vous créez maintenant en est l’administrateur. Vous choisirez ensuite, depuis l’administration, qui d’autre peut s’inscrire.',
        submit: 'Créer le compte administrateur',
      },
      closed: {
        title: 'Inscription sur invitation uniquement',
        description: 'Demandez un lien d’invitation à un administrateur de cet espace de travail.',
      },
      invalidInvitation: {
        title: 'Cette invitation ne fonctionne plus',
        description:
          'Elle a été utilisée, révoquée ou a expiré. Demandez-en une nouvelle à un administrateur de cet espace de travail.',
      },
    },
  },
  frame: {
    backHome: 'Retour à votre compte',
  },
  account: {
    name: 'Compte',
    navigation: {
      profile: 'Profil',
      security: 'Sécurité',
      appearance: 'Apparence',
      deletion: 'Supprimer le compte',
    },
    profile: {
      title: 'Profil',
      description:
        'Comment vous apparaissez aux personnes et aux applications de cette plateforme.',
      changePicture: 'Changer votre photo de profil',
    },
    security: {
      title: 'Sécurité',
      description: 'Comment vous prouvez votre identité à la connexion.',
      password: {
        title: 'Mot de passe',
        description:
          'Le changer vous déconnecte de tous les autres navigateurs, au cas où quelqu’un d’autre le connaîtrait.',
        changed: 'Mot de passe changé',
        changedDescription: 'Tous les autres navigateurs ont été déconnectés.',
        failed: 'Impossible de changer votre mot de passe',
        current: 'Mot de passe actuel',
        new: 'Nouveau mot de passe',
        confirmation: 'Confirmez le nouveau mot de passe',
        submit: 'Changer le mot de passe',
        currentMissing: 'Saisissez votre mot de passe actuel.',
        mismatch: 'Les deux mots de passe ne correspondent pas.',
      },
    },
    appearance: {
      title: 'Apparence',
      description: 'Comment Ismou s’affiche et vous parle, dans toutes les applications.',
      language: {
        title: 'Langue',
        description: 'Les applications l’adoptent au prochain renouvellement de votre session.',
        label: 'Langue',
        saved: 'Langue enregistrée',
        failed: 'Impossible de changer la langue',
      },
    },
    deletion: {
      title: 'Supprimer le compte',
      description: 'Quitter définitivement cette plateforme.',
      section: {
        title: 'Supprimer votre compte',
        description: 'Une fois supprimé, votre compte disparaît définitivement.',
        consequences: {
          signedOut:
            'Vous êtes déconnecté d’Ismou et de toutes les applications, sur tous vos appareils.',
          erased:
            'Votre nom, votre adresse e-mail et vos permissions sont effacés. Personne ne peut les restaurer.',
          appData:
            'Les applications peuvent conserver ce que vous y avez enregistré : supprimez-le d’abord si c’est important.',
          emailFreed:
            'L’adresse e-mail redevient libre : n’importe qui peut s’inscrire à nouveau avec.',
        },
        delete: 'Supprimer mon compte',
      },
      dialog: {
        title: 'Supprimer définitivement votre compte ?',
        description: 'Saisissez votre mot de passe pour confirmer. Cette action est irréversible.',
        failed: 'Impossible de supprimer votre compte',
        keep: 'Garder mon compte',
        confirm: 'Supprimer mon compte',
      },
    },
  },
  admin: {
    name: 'Admin',
    home: {
      title: 'Administration',
      restricted: 'Seul un administrateur peut administrer cette plateforme.',
    },
    navigation: {
      logs: 'Journaux',
      settings: 'Paramètres',
      marketplace: 'Boutique',
    },
    restricted: 'Accès restreint',
    settings: {
      title: 'Paramètres',
      description:
        'Comment fonctionne cet espace de travail : qui peut le rejoindre, où vivent ses applications.',
      tabs: 'Paramètres',
      signUpTab: 'Inscription',
      appsTab: 'Applications',
      restricted: 'Seul un administrateur peut voir ces réglages.',
      appsRestricted: 'Seul un administrateur peut voir les réglages des applications.',
      signUp: {
        title: 'Inscription',
        description:
          'Si toute personne qui accède à cet espace de travail peut y créer un compte. Les liens d’invitation fonctionnent dans tous les cas.',
        label: 'Tout le monde peut s’inscrire',
        openHint: 'Toute personne qui accède à cet espace de travail peut créer un compte.',
        closedHint: 'Seules les personnes ayant un lien d’invitation peuvent créer un compte.',
        loadFailed: 'Impossible de charger le réglage d’inscription',
        failed: 'L’inscription n’a pas changé',
      },
      invitations: {
        title: 'Invitations',
        description:
          'Tant que l’inscription est fermée, des liens qui créent chacun un compte. Chacun sert une fois, jusqu’à son expiration.',
        createButton: 'Créer une invitation',
        loading: 'Chargement des invitations',
        loadFailed: 'Impossible de charger les invitations',
        empty: 'Aucune invitation pour l’instant.',
        anyone: 'Toute personne ayant le lien',
        deletedAccount: 'Compte supprimé',
        states: { pending: 'En attente', used: 'Utilisée', expired: 'Expirée' },
        createdBy: (name: string, date: string) => `Créée par ${name}, le ${date}`,
        expires: (date: string) => `Expire le ${date}`,
        expired: (date: string) => `Expirée le ${date}`,
        usedBy: (name: string, date: string) => `Utilisée par ${name}, le ${date}`,
        revoke: 'Révoquer',
        actionsFor: (name: string) => `Actions pour ${name}`,
        revocation: {
          title: 'Révoquer cette invitation ?',
          description: 'Son lien cesse aussitôt de fonctionner.',
          descriptionFor: (email: string) =>
            `Le lien envoyé à ${email} cesse aussitôt de fonctionner.`,
          confirm: 'Révoquer',
          failed: 'L’invitation n’a pas été révoquée',
        },
        create: {
          title: 'Créer une invitation',
          description:
            'Un lien qui crée un compte. Envoyez-le vous-même, par le moyen de votre choix.',
          email: 'E-mail (facultatif)',
          emailHint: 'Seule cette adresse pourra alors s’inscrire avec le lien.',
          lifetime: 'Valable',
          days: (days: number) => (days === 1 ? '1 jour' : `${days} jours`),
          failed: 'L’invitation n’a pas été créée',
          submit: 'Créer le lien',
          createdTitle: 'Invitation créée',
          createdFor: (email: string) => `Envoyez ce lien à ${email} : il inscrit cette adresse.`,
          createdForAnyone: 'Envoyez ce lien à la personne que vous invitez : il crée un compte.',
          shownOnce:
            'Copiez-le maintenant : il n’est affiché que cette fois. S’il est perdu, révoquez-le et créez-en un autre.',
          done: 'Terminé',
        },
      },
    },
    search: {
      placeholder: 'Rechercher dans Admin',
      recentAccounts: 'Utilisateurs récents',
      administrator: 'Administrateur',
      accounts: 'Rechercher des utilisateurs',
      apps: 'Rechercher des applications',
      noMatchDescription: 'Vérifiez l’orthographe, ou essayez un autre mot.',
      clear: 'Effacer la recherche',
    },
    permissions: {
      none: 'Aucune permission',
      standard: 'Permissions standard',
      standardDescription: 'Son profil, et ses propres données dans chaque application',
    },
    capabilities: {
      version: (version: number) => `version ${version}`,
      provided: 'Fourni par cette application',
      permissions: (count: number) => (count === 1 ? '1 permission' : `${count} permissions`),
      provides: (count: number) => (count === 1 ? 'Fournit 1 type' : `Fournit ${count} types`),
      unlisted: 'Absente du sélecteur d’applications',
      assistant: 'Assistant',
      assistantInUse: 'Assistant utilisé',
      offersAssistant: 'Se propose comme assistant dans chaque application',
      template: 'modèle',
    },
    accounts: {
      description:
        'Toutes les personnes qui ont un compte sur cette plateforme, et ce qu’elles ont le droit de faire.',
      restricted: 'Seul un administrateur peut voir les utilisateurs.',
      loading: 'Chargement des utilisateurs',
      failed: 'Impossible de charger les utilisateurs',
      noMatch: (query: string) => `Aucun utilisateur ne correspond à « ${query} »`,
      count: (shown: number, total: number) => {
        const noun = total > 1 ? 'utilisateurs' : 'utilisateur';
        return shown === total ? `${total} ${noun}` : `${shown} sur ${total} ${noun}`;
      },
      actionsFor: (name: string) => `Actions pour ${name}`,
      editPermissions: 'Modifier les permissions',
      editPermissionsOf: (name: string) => `Modifier les permissions de ${name}`,
      copyEmail: 'Copier l’e-mail',
      rights: {
        title: (name: string) => `Droits d’administration de ${name}`,
        description:
          'Chaque compte peut utiliser son profil et les applications. Ces droits lui permettent aussi d’administrer la plateforme.',
        failed: 'Impossible d’enregistrer',
      },
    },
    apps: {
      description:
        'Les applications connectées à cette plateforme. On s’y connecte avec son compte Ismou.',
      restricted: 'Seul un administrateur peut voir les applications.',
      loading: 'Chargement des applications',
      failed: 'Impossible de charger les applications',
      empty: {
        title: 'Aucune application pour l’instant',
        canManage:
          'Une application affiche son manifeste tant qu’elle n’est pas enrôlée : collez-le ici avec Enrôler une application.',
        cannotManage: 'Les applications apparaissent ici une fois enrôlées par un administrateur.',
      },
      noMatch: (query: string) => `Aucune application ne correspond à « ${query} »`,
      count: (shown: number, total: number) => {
        const noun = total > 1 ? 'applications' : 'application';
        return shown === total ? `${total} ${noun}` : `${shown} sur ${total} ${noun}`;
      },
      enrolled: (host: string, date: string) => `${host} · enrôlée le ${date}`,
      actionsFor: (name: string) => `Actions pour ${name}`,
      open: 'Ouvrir l’application',
      openNamed: (name: string) => `Ouvrir ${name}`,
      copyAddress: 'Copier l’adresse',
      revoke: 'Révoquer',
      reorderFailed: 'Impossible de réordonner les applications',
      details: {
        open: 'Voir les détails',
        title: 'Détails de l’application',
        description: (name: string) => `Ce que ${name} peut faire sur cette plateforme.`,
        permissions: 'Elle peut',
        types: 'Types d’entités',
        provides: 'Elle fournit',
        kinds: 'Elle reconnaît',
        handles: 'Elle prend en charge',
        identifier: 'Identifiant',
      },
      revocation: {
        title: (name: string) => `Révoquer ${name} ?`,
        description: (name: string) =>
          `Tout le monde sera déconnecté de ${name}, qui ne pourra plus connecter personne. Vous pourrez l’enrôler à nouveau plus tard.`,
        deleteFiles: 'Supprimer aussi ses fichiers',
        deleteFilesDescription: (name: string) =>
          `Les fichiers que ${name} a déposés sur la plateforme. Gardez-les pour l’enrôler à nouveau avec ses fichiers.`,
        failed: 'Impossible de révoquer',
        confirm: 'Révoquer',
      },
      update: {
        pending: 'Mise à jour à approuver',
        review: 'Examiner la mise à jour',
        title: (name: string) => `${name} demande davantage`,
        description:
          'Sa mise à jour demande plus que ce que vous avez approuvé. Tant que vous ne l’approuvez pas, elle garde ce qu’elle a ; une fois approuvée, chacun autorise les nouvelles permissions à sa prochaine connexion.',
        address: 'Adresse',
        moved: (from: string, to: string) => `De ${from} à ${to}`,
        permissions: 'Elle pourrait aussi',
        types: 'Types d’entités nouveaux ou plus récents',
        provides: 'Elle fournirait aussi',
        kinds: 'Elle reconnaîtrait aussi',
        handles: 'Elle prendrait aussi en charge',
        approve: 'Approuver',
        decline: 'Refuser',
        failed: 'Impossible de statuer sur la mise à jour',
      },
    },
    nativeClients: {
      title: 'Applications installées',
      description:
        'Les applications installées sur les téléphones et les ordinateurs. On s’y connecte avec son compte Ismou.',
      loading: 'Chargement des applications installées',
      failed: 'Impossible de charger les applications installées',
      empty: 'Aucune application installée n’est enrôlée.',
      enrolled: (date: string) => `Enrôlée le ${date}`,
      permissionCount: (count: number) => (count > 1 ? `${count} permissions` : '1 permission'),
      builtIn: 'Intégrée',
      enrollment: {
        title: 'Enrôler une application installée',
        description: 'Collez le manifeste qui l’accompagne, puis vérifiez ce qu’elle demande.',
        manifestHint:
          'Son éditeur le fournit : `native-client.json` pour les applications mobiles Ismou.',
        invalidManifest: 'Ce n’est pas le manifeste d’une application installée.',
        redirects: 'Retour vers',
        handOff:
          'On peut s’y connecter aussitôt. L’enrôler à nouveau déconnecte tous les appareils.',
      },
      revocation: {
        title: (name: string) => `Révoquer ${name} ?`,
        description: (name: string) =>
          `Tous les appareils connectés à ${name} sont déconnectés, et plus personne ne peut s’y connecter. Vous pourrez l’enrôler à nouveau plus tard.`,
        failed: 'Impossible de révoquer',
        confirm: 'Révoquer',
      },
    },
    enrollment: {
      title: 'Enrôler une application',
      description: 'Indiquez l’adresse de l’application, puis examinez ce qu’elle demande.',
      reviewDescription: 'Examinez ce qu’elle demande avant de la connecter à Ismou.',
      address: 'Adresse',
      addressHint:
        'Là où vit l’application. Ismou y lit son manifeste : une application non enrôlée renvoie aussi ici d’elle-même.',
      invalidAddress: 'Saisissez l’adresse complète de l’application, commençant par https://.',
      pasteInstead: 'Coller plutôt son manifeste',
      addressInstead: 'Indiquer plutôt son adresse',
      manifest: 'Manifeste',
      manifestHint:
        'Une application affiche son manifeste tant qu’elle n’est pas enrôlée : copiez-le depuis celle-ci.',
      invalidManifest: 'Ce n’est pas un manifeste d’application.',
      review: 'Examiner',
      reviewFailed: 'Impossible d’examiner cette application',
      handOff: (host: string) =>
        `${host} s’aperçoit de son enrôlement en quelques secondes : chacun peut alors s’y connecter.`,
      enrolled: (name: string) => `${name} est enrôlée`,
      failed: 'Échec de l’enrôlement',
      enroll: (name: string) => `Enrôler ${name}`,
      checks: 'Vérifications',
      permissions: 'Elle pourra',
      types: 'Types d’entités',
      provides: 'Elle fournira',
      kinds: 'Elle reconnaîtra',
      handles: 'Elle prendra en charge',
      identifier: 'Identifiant',
      allClear: 'Rien d’inhabituel à signaler pour cette application.',
      warnings: {
        insecure_transport: {
          title: 'Connexion non chiffrée',
          description:
            'Cette application n’est pas servie en HTTPS. Les données qu’elle reçoit pourraient être interceptées.',
        },
        replaces_enrolled_app: {
          title: 'Déjà enrôlée',
          description:
            'Cette application est déjà enrôlée. L’enrôler à nouveau remplace ce qu’elle peut faire et en déconnecte tout le monde ; ses données et ses fichiers restent.',
        },
        shares_core_origin: {
          title: 'Partage l’adresse d’Ismou',
          description:
            'Cette application vit sous l’adresse d’Ismou. Ses pages pourraient agir au nom de toute personne connectée à Ismou, administrateurs compris : ne l’enrôlez que si vous lui faites autant confiance qu’à Ismou.',
        },
        sensitive_permissions: {
          title: 'Permissions sensibles',
          description:
            'Cette application demande des permissions qui lui permettent d’agir au nom des personnes qui l’utilisent. N’enrôlez que des applications de confiance.',
        },
        any_type_permissions: {
          title: 'Permissions sur tous les types',
          description:
            'Cette application demande des permissions sur tous les types d’entités, y compris ceux des applications enrôlées plus tard. Chacun autorise chaque type en s’y connectant.',
        },
      },
    },
    core: {
      title: 'Ismou',
      loading: 'Chargement de la version d’Ismou',
      loadFailed: 'Impossible de charger la version d’Ismou',
      version: (version: string) => `Ismou ${version}`,
      upToDate: 'À jour',
      available: (version: string) => `La version ${version} est disponible.`,
      unavailable: 'Impossible de chercher une nouvelle version.',
      badges: { updating: 'Mise à jour', available: 'Mise à jour disponible', upToDate: 'À jour' },
      steps: {
        downloading: (version: string) => `Téléchargement de la version ${version}…`,
        installing: (version: string) => `Installation de la version ${version}…`,
        restarting: 'Redémarrage d’Ismou…',
        reloading: 'Ismou est de retour : chargement de la nouvelle version…',
      },
      progress: 'Avancement de la mise à jour',
      notes: 'Notes de version',
      check: 'Rechercher des mises à jour',
      checked: 'Ismou et ses applications sont à jour',
      checkFailed: 'Impossible de chercher une nouvelle version',
      update: (version: string) => `Mettre à jour vers ${version}`,
      updating: 'Mise à jour',
      updated: (version: string) => `Ismou a été mis à jour vers ${version}`,
      appsBusy:
        'Des applications sont en cours d’installation ou de mise à jour : attendez qu’elles aient fini.',
      notUpdatable: (version: string) =>
        `La version ${version} est sortie. Cet Ismou ne se met pas à jour de lui-même : récupérez sa nouvelle image.`,
      failed: 'Ismou n’a pas été mis à jour',
      rolledBack: {
        title: (to: string, from: string) =>
          `La version ${to} n’a pas démarré : ${from} tourne de nouveau`,
        description:
          'Ses données ont été restaurées telles qu’avant. Ce qu’elle a dit avant de s’arrêter :',
      },
      confirm: {
        title: (version: string) => `Mettre à jour Ismou vers ${version} ?`,
        description:
          'Ismou la télécharge, puis redémarre dessus : tout le monde le perd quelques secondes, applications comprises. Si la nouvelle version ne démarre pas, l’actuelle tourne de nouveau, avec ses données telles qu’avant.',
        appsKeepRunning: 'Toutes les applications continuent de tourner.',
        appsTitle: 'Certaines applications changent avec lui',
        appUpdates: (name: string, version: string) =>
          `${name} passe à la version ${version} en même temps.`,
        appPauses: (name: string) =>
          `${name} se met en pause jusqu’à sa version pour cet Ismou, qu’elle installe d’elle-même.`,
        othersKeepRunning: 'Les autres applications continuent de tourner.',
        actionWithApps: (count: number) =>
          count === 1
            ? 'Mettre à jour Ismou et 1 application'
            : `Mettre à jour Ismou et ${count} applications`,
        notes: 'Lire les notes de version',
        action: (version: string) => `Mettre à jour vers ${version}`,
      },
    },
    updates: {
      available: (count: number) =>
        count === 1 ? 'Une mise à jour est disponible' : `${count} mises à jour sont disponibles`,
      description: 'Chaque application redémarre sur sa nouvelle version, en quelques secondes.',
      updating: (done: number, total: number) => `Mise à jour : ${done} sur ${total}`,
      needsCoreTitle: (count: number) =>
        count === 1 ? 'Une mise à jour attend Ismou' : `${count} mises à jour attendent Ismou`,
      needsCore: (names: string) => `${names} : mettez d’abord Ismou à jour.`,
      waitingForCore: 'Ismou est en cours de mise à jour : les applications attendent son retour.',
      updateOne: 'Mettre à jour',
      updateAll: 'Tout mettre à jour',
      updated: (name: string, version: string) => `${name} a été mise à jour vers ${version}`,
      installed: (name: string) => `${name} a été installée`,
      restarting: (name: string) => `Redémarrage de ${name}…`,
      restarted: (name: string) => `${name} a redémarré`,
      failedNamed: (name: string) => `${name} n’a pas démarré`,
      failed: 'Les applications n’ont pas été mises à jour',
    },
    marketplace: {
      compatibility: {
        coreOutdated: 'Attend la mise à jour d’Ismou',
        appOutdated: 'Faite pour un Ismou plus ancien',
      },
      coreUpdating: 'Ismou est en cours de mise à jour : attendez son retour.',
      installing: 'Installation',
      addressing: {
        title: 'Adresses des applications',
        description:
          'Sous un chemin de l’adresse d’Ismou, ou chacune sur un sous-domaine : une origine à elle, plus sûre, qui demande un enregistrement DNS et un certificat par application (ou génériques). Les applications inscrites depuis ailleurs gardent leur adresse.',
        label: 'Adresse',
        modes: { path: 'Sous un chemin', subdomain: 'Sur des sous-domaines' },
        example: (url: string) => `Par exemple ${url}`,
        current: (mode: string, url: string) => `${mode} : par exemple ${url}.`,
        loadFailed: 'Impossible de charger l’adresse des applications',
        failed: 'Les applications n’ont pas changé d’adresse',
        switched: 'Les applications redémarrent à leur nouvelle adresse.',
        confirm: {
          title: (mode: string) => `Déplacer les applications : ${mode.toLowerCase()} ?`,
          toSubdomains: (url: string) =>
            `Chaque application passe sur un sous-domaine d’Ismou (${url}). Ismou vérifie d’abord que le sous-domaine de chaque application l’atteint : donnez ces adresses à votre proxy avec leurs certificats (dans Coolify, ajoutez-les aux domaines d’Ismou), et un enregistrement DNS pour chacune, ou un générique.`,
          toPaths: (url: string) =>
            `Chaque application revient sous un chemin de l’adresse d’Ismou (${url}). Son sous-domaine y redirige tant que l’enregistrement DNS reste.`,
          restart:
            'Chaque application redémarre à sa nouvelle adresse, en quelques secondes. Les anciens liens mènent aux nouvelles adresses ; chacun se reconnecte aux applications, via Ismou.',
          action: 'Déplacer les applications',
        },
      },
      title: 'Boutique',
      description:
        'Les applications des dépôts auxquels vous faites confiance : Ismou les télécharge, les exécute sous sa propre adresse et les enrôle.',
      restricted: 'Seul un administrateur peut gérer la boutique.',
      loading: 'Chargement de la boutique',
      loadFailed: 'Impossible de charger la boutique',
      failed: 'Cela n’a pas fonctionné',
      actionsFor: (name: string) => `Actions pour ${name}`,
      install: 'Installer',
      enroll: 'Enrôler',
      update: (version: string) => `Mettre à jour vers ${version}`,
      version: (version: string) => `Version ${version}`,
      restart: 'Redémarrer',
      removeRepository: 'Retirer le dépôt',
      builtIn: 'Intégré',
      repositoryRemoved: 'Son dépôt a été retiré : elle continue de tourner.',
      states: {
        installing: 'Installation',
        starting: 'Démarrage',
        running: 'En marche',
        stopped: 'Arrêtée',
        failed: 'En échec',
        waiting: 'Attend sa nouvelle version',
        notEnrolled: 'Non enrôlée',
      },
      empty: {
        title: 'Aucun dépôt',
        description: 'Ajoutez le dépôt d’une application pour l’installer d’ici.',
      },
      addRepository: {
        title: 'Ajouter un dépôt',
        description: 'La boutique présente l’application qu’il décrit, dans son ismou-app.json.',
        url: 'Adresse',
        urlHint: 'Un dépôt GitHub, ou l’un de ses dossiers (…/tree/main/apps/drive).',
        invalidUrl: 'Saisissez l’adresse complète du dépôt, commençant par https://.',
        trust: {
          title: 'Seulement un dépôt de confiance',
          description:
            'Ismou exécute ce qu’il publie, sous sa propre adresse : ses applications peuvent faire tout ce qu’Ismou peut faire.',
        },
        failed: 'Impossible d’ajouter ce dépôt',
        confirm: 'Ajouter',
      },
      uninstall: {
        action: 'Désinstaller',
        title: (name: string) => `Désinstaller ${name} ?`,
        description: (name: string) =>
          `${name} s’arrête et est révoquée : tout le monde en est déconnecté.`,
        deleteData: 'Supprimer aussi ses données',
        deleteDataDescription: (name: string) =>
          `Tout ce que ${name} a enregistré disparaît définitivement, y compris ses fichiers sur Ismou.`,
        failed: 'Impossible de désinstaller',
        confirm: 'Désinstaller',
      },
    },
    logs: {
      title: 'Journaux',
      description:
        'Qui a fait quoi sur la plateforme, et depuis quelle application. Conservés 90 jours.',
      restricted: 'Seul un administrateur peut voir les journaux d’activité.',
      label: 'Activité',
      loading: 'Chargement de l’activité',
      failed: 'Impossible de charger l’activité',
      noMatch: {
        title: 'Aucune activité correspondante',
        description: 'Rien ne correspond à ces filtres sur les 90 derniers jours.',
      },
      empty: {
        title: 'Aucune activité pour l’instant',
        description:
          'Les connexions, les modifications et ce que signalent les applications apparaissent ici.',
      },
      clearFilters: 'Effacer les filtres',
      columns: {
        time: 'Heure',
        level: 'Niveau',
        action: 'Action',
        app: 'Application',
      },
      row: (action: string, time: string) => `${action}, ${time}`,
      actionsFor: (action: string) => `Actions pour ${action}`,
      loadOlder: 'Charger l’activité plus ancienne',
      end: (count: number) =>
        `${count > 1 ? `${count} événements` : `${count} événement`} · début du journal`,
      justNow: 'à l’instant',
      coreApp: 'Noyau Ismou',
      deletedAccount: 'Compte supprimé',
      noAccount: 'Aucun compte',
      deletedApp: 'Application supprimée',
      levels: {
        info: 'Info',
        warn: 'Avertissement',
        error: 'Erreur',
      },
      filters: {
        label: 'Filtres',
        clear: 'Effacer les filtres',
        account: {
          filterBy: 'Filtrer par utilisateur',
          search: 'Rechercher des utilisateurs',
          placeholder: 'Rechercher par nom ou e-mail',
          all: 'Tous les utilisateurs',
          restricted: (permission: string) =>
            `Lister les utilisateurs nécessite la permission « ${permission} ». Ouvrez un événement pour filtrer sur son utilisateur.`,
        },
        app: {
          label: 'Application',
          filterBy: 'Filtrer par application',
          all: 'Toutes les applications',
        },
        level: {
          label: 'Niveau',
          filterBy: 'Filtrer par niveau',
          all: 'Tous les niveaux',
          warn: 'Avertissements et erreurs',
          error: 'Erreurs uniquement',
        },
        action: {
          label: 'Action',
          filterBy: 'Filtrer par action',
          all: 'Toutes les actions',
          other: 'Autres',
          groups: {
            account: 'Comptes',
            admin: 'Administration',
            app: 'Applications',
            entity: 'Partage',
            storage: 'Stockage',
          },
        },
      },
      event: {
        level: 'Niveau',
        action: 'Action',
        account: 'Compte',
        app: 'Application',
        eventId: 'ID de l’événement',
        accountId: 'ID du compte',
        appId: 'ID de l’application',
        details: 'Détails',
        noDetails: 'Aucun détail.',
        onlyAction: 'Afficher uniquement cette action',
        onlyAccount: 'Afficher uniquement l’activité de ce compte',
        onlyApp: 'Afficher uniquement l’activité de cette application',
      },
    },
  },
};
