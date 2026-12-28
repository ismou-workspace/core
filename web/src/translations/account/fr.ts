import type { account as en } from './en';

export const account: typeof en = {
  changePhoto: 'Changer la photo',
  photoTitle: 'Votre photo',
  badPhoto: "Ce fichier n'est pas une photo utilisable.",
  notificationsBlocked: 'Ce navigateur bloque les notifications. Autorisez-les dans ses réglages.',
  notResponding: 'Ne répond pas',
  notConnected: 'Non relié',
  openOnce: 'Ouvrez-la une fois pour voir ses réglages',
  noApp: "Aucune app pour l'instant",
  noAppText: 'Un administrateur peut en ajouter.',
  unopened: (scheme: string) => `Aucune app n'ouvre ce genre de lien (${scheme}).`,
  sourcesIntro: 'Réunies dans toutes les apps',
  onYourServer: 'Sur votre serveur',
  connect: 'Relier un compte',
  connectText: "Son contenu s'affichera avec le reste, dans chaque app.",
  noSource: 'Ajoutez Google ou un autre service depuis la boutique.',
  openStore: 'Ouvrir la boutique',
  seeSpace: 'Voir ce qui prend de la place',
  storageQuestion: "Qu'est-ce qui prend de la place ?",
};
