/* The words the client's functions give, the same in every client. */

export const en = {
  /** An answer's steps (`describeToolStep`). */
  steps: {
    searched: (query: string) => `Searched “${query}”`,
    read: (site: string) => `Read ${site}`,
    ran: (command: string) => `Ran ${command}`,
    opened: (name: string) => `Opened ${name}`,
    wrote: (name: string) => `Wrote ${name}`,
    edited: (name: string) => `Edited ${name}`,
    memoryRead: (name: string) => `Recalled ${name}`,
    memoryWrote: (name: string) => `Remembered in ${name}`,
    memoryForgot: (name: string) => `Forgot ${name}`,
    drewImage: (name: string) => `Drew ${name}`,
    used: (tool: string) => `Used ${tool}`,
    reacted: (emoji: string) => `Reacted ${emoji}`,
    stayedSilent: 'Stayed silent',
    exitCode: (code: number) => `Ended with code ${code}.`,
    /** A type's plural, lowercase, when it isn't known: "entities". */
    entities: 'entities',
    foundEntities: (plural: string) => `Looked through your ${plural}`,
    searchedEntities: (plural: string, query: string) => `Searched your ${plural} for “${query}”`,
    readEntity: 'Read one of your things',
    openedEntity: 'Read one of your files',
    describedType: (plural: string) => `Looked at what ${plural} hold`,
    ranPageAction: (action: string) => `Acted on the page: ${action}`,
  },
  /** The line under her name while she answers (`activityOf`). */
  activity: {
    thinking: 'Thinking',
    writing: 'Writing',
    searching: 'Searching',
    reading: (subject: string) => `Reading “${subject}”`,
    readingSomething: 'Reading',
    drawing: 'Drawing',
    computer: 'Working on her computer',
    offline: 'Offline',
  },
};

/** The words of one language. */
export type ArtemisClientMessages = typeof en;
