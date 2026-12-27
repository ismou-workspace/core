import type { Feature, Service } from '@ismou-workspace/artemis-contracts';

/** Artemis's providers and features, as administrators set them. */
export const en = {
  settings: {
    providers: {
      title: 'Providers',
      description:
        'The outside services Artemis reaches, for everyone: only administrators see and set them.',
      loadFailed: 'The providers could not be loaded',
      emptyTitle: 'No provider yet',
      emptyDescription: 'Add one with its API key: Artemis needs a model provider to answer.',
      add: 'Add a provider',
      addDescription: 'Each provider brings its features.',
      allAdded: 'Every provider is set up.',
      back: 'Back to the providers',
      names: {
        melious: 'Melious',
        mistral: 'Mistral AI',
        brave: 'Brave Search',
        openai: 'OpenAI',
        exa: 'Exa',
        typesafe: 'TypeSafe AI',
        anthropic: 'Anthropic',
        dormice: 'Dormice',
      } satisfies Record<Service, string>,
      removeDescriptions: {
        melious:
          'Conversations that use a Melious model stop answering, and its web search stops, until Melious is set again.',
        mistral: 'Conversations that use a Mistral model stop answering until it is set again.',
        brave: 'Answers stop showing pictures and products.',
        openai:
          'Artemis stops drawing pictures and writing live dictation, and conversations that use an OpenAI model stop answering.',
        exa: 'Artemis stops searching the web with Exa.',
        typesafe: 'The reasoning effort is no longer chosen automatically.',
        anthropic: 'Conversations that use a Claude model stop answering until it is set again.',
        dormice:
          'Computers stop working, and skills with them. The sandboxes stay on the Dormice server.',
      } satisfies Record<Service, string>,
      keyDescriptions: {
        melious: 'Its API key, from your Melious account.',
        mistral: 'Its API key, from your Mistral AI account.',
        brave:
          'Up to three keys are used in turn: the credit error comes only when all of them are spent.',
        openai: 'Its API key, from your OpenAI account.',
        exa: 'Its API key, from your Exa account.',
        typesafe:
          'Its API key, from the TypeSafe AI console. Its decision model, Jev, can then choose the reasoning effort for each message.',
        anthropic: 'Its API key, from your Claude Console account.',
        dormice: 'The address of your Dormice server and its API token.',
      } satisfies Record<Service, string>,
      key: 'API key',
      address: 'Server address',
      region: {
        label: (name: string) => `Where ${name} runs`,
        auto: 'Auto',
        eu: 'EU',
        us: 'US',
        price: (factor: number) => `×${factor} price`,
      },
      keyTooShort: (length: number) => `At least ${length} characters.`,
      options: (name: string) => `Manage ${name}`,
      replaceKey: 'Replace the key',
      addKey: 'Add a key',
      removeKey: (keyHint: string) => `Remove the key ending ${keyHint}`,
      remove: 'Remove provider',
      keyRemoveFailed: 'The key could not be removed',
      saved: (name: string) => `${name} saved`,
      saveFailed: 'The provider could not be saved',
      removeTitle: (name: string) => `Remove ${name}?`,
      removeKeys: (count: number) =>
        count === 1 ? 'Its key is removed.' : `All ${count} keys are removed.`,
      removeFailed: 'The provider could not be removed',
    },
    features: {
      title: 'Features',
      description: 'Which provider does what, among those set up above.',
      loadFailed: 'The features could not be loaded',
      none: 'No provider',
      builtin: 'Built into the model',
      saved: 'Choice saved',
      saveFailed: 'The choice could not be saved',
      levels: {
        none: 'None',
        low: 'Low',
        medium: 'Medium',
        high: 'High',
        xhigh: 'Very high',
        max: 'Maximum',
        auto: 'Auto - Jev - Typesafe AI',
      },
      names: {
        chat: 'Answers',
        reasoning: 'Reasoning',
        dictation: 'Dictation',
        images: 'Image generation',
        visuals: 'Pictures and products',
        webSearch: 'Web search',
        sandbox: 'Computer and skills',
      } satisfies Record<'chat' | 'reasoning' | Feature, string>,
      descriptions: {
        chat: 'The model of new conversations. A conversation keeps the one it started with.',
        reasoning: 'How hard the model thinks before answering, kept for each model.',
        dictation: 'OpenAI writes as you speak; Melious once you are done.',
        images: 'Pictures drawn and edited.',
        visuals: 'Pictures and products found on the web.',
        webSearch:
          'Searching and reading the web. Built in: the model’s own, when it has one; else Brave or Exa.',
        sandbox: 'A permanent sandbox per person, and the skills kept in it.',
      } satisfies Record<'chat' | 'reasoning' | Feature, string>,
      price: (price: { currency: string; input: number; output: number }) =>
        `${price.input} / ${price.output} ${price.currency} per million tokens (in / out)`,
    },
  },
};

export type ArtemisSettingsMessages = typeof en;
