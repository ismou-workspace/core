import type { ArtemisClientMessages } from './en.ts';

export const fr: ArtemisClientMessages = {
  steps: {
    searched: (query: string) => `Recherche « ${query} »`,
    read: (site: string) => `Lecture de ${site}`,
    ran: (command: string) => `Exécution de ${command}`,
    opened: (name: string) => `Ouverture de ${name}`,
    wrote: (name: string) => `Écriture de ${name}`,
    edited: (name: string) => `Modification de ${name}`,
    memoryRead: (name: string) => `Lecture de ${name} en mémoire`,
    memoryWrote: (name: string) => `Mémorisé dans ${name}`,
    memoryForgot: (name: string) => `Oubli de ${name}`,
    drewImage: (name: string) => `Création de l’image ${name}`,
    used: (tool: string) => `Utilisation de ${tool}`,
    reacted: (emoji: string) => `Réaction ${emoji}`,
    stayedSilent: 'Silence',
    exitCode: (code: number) => `La commande s’est terminée avec le code ${code}.`,
    entities: 'éléments',
    foundEntities: (plural: string) => `Consultation de vos ${plural}`,
    searchedEntities: (plural: string, query: string) =>
      `Recherche de « ${query} » dans vos ${plural}`,
    readEntity: 'Lecture d’un de vos éléments',
    openedEntity: 'Lecture d’un de vos fichiers',
    describedType: (plural: string) => `Examen du contenu des ${plural}`,
    ranPageAction: (action: string) => `Action sur la page : ${action}`,
  },
  activity: {
    thinking: 'Elle réfléchit',
    writing: 'Elle écrit',
    searching: 'Elle cherche',
    reading: (subject: string) => `Elle lit « ${subject} »`,
    readingSomething: 'Elle lit',
    drawing: 'Elle dessine',
    computer: 'Elle travaille sur son ordinateur',
    offline: 'Hors ligne',
  },
};
