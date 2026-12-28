/** The example of the SDK's `settings.md`, "The hardest case: Artemis's providers". */
export const HARDEST_CASE = {
  title: 'Artemis',
  blocks: [
    {
      block: 'list',
      id: 'providers',
      title: 'Providers',
      empty: {
        title: 'No provider yet',
        text: 'Artemis needs one to answer.',
      },
      items: [
        {
          id: 'mistral',
          title: 'Mistral AI',
          description: 'Answers · key …7Kq2',
          media: {
            image: '/providers/mistral.svg',
          },
          actions: [
            {
              id: 'set-key',
              label: 'Replace the key',
              form: {
                title: 'Mistral AI',
                submit: 'Save',
                blocks: [
                  {
                    block: 'section',
                    fields: [
                      {
                        kind: 'secret',
                        id: 'key',
                        label: 'Key',
                        set: true,
                        lastCharacters: '7Kq2',
                      },
                    ],
                  },
                ],
              },
            },
            {
              id: 'remove-provider',
              label: 'Remove',
              tone: 'danger',
              confirm: {
                title: 'Remove Mistral AI?',
                text: 'Conversations started with it change model.',
                label: 'Remove',
              },
            },
          ],
        },
      ],
      actions: [
        {
          id: 'add-provider',
          label: 'Add a provider',
          pick: [
            {
              id: 'anthropic',
              title: 'Anthropic',
              description: 'Answers, web',
              media: {
                image: '/providers/anthropic.svg',
              },
              form: {
                submit: 'Save',
                blocks: [
                  {
                    block: 'section',
                    fields: [
                      {
                        kind: 'secret',
                        id: 'key',
                        label: 'Key',
                        set: false,
                        required: true,
                      },
                    ],
                  },
                ],
              },
            },
            {
              id: 'dormice',
              title: 'Dormice',
              description: 'Computer and skills',
              media: {
                image: '/providers/dormice.svg',
              },
              form: {
                submit: 'Save',
                blocks: [
                  {
                    block: 'section',
                    fields: [
                      {
                        kind: 'text',
                        id: 'url',
                        label: 'Address',
                        value: '',
                        format: 'url',
                        required: true,
                      },
                      {
                        kind: 'secret',
                        id: 'key',
                        label: 'Token',
                        set: false,
                        required: true,
                      },
                    ],
                  },
                ],
              },
            },
          ],
        },
      ],
    },
    {
      block: 'section',
      title: 'Who does what',
      note: 'A conversation keeps the model it started with.',
      fields: [
        {
          kind: 'choice',
          id: 'chat',
          label: 'Answers',
          value: 'mistral:flash',
          options: [
            {
              value: 'mistral:flash',
              label: 'Mistral Flash',
              group: 'Mistral AI',
              hint: 'The price, per million tokens',
            },
          ],
        },
        {
          kind: 'choice',
          id: 'reasoning',
          label: 'Thinks',
          value: 'low',
          options: [
            {
              value: 'none',
              label: 'Not at all',
            },
            {
              value: 'low',
              label: 'A little',
            },
          ],
        },
        {
          kind: 'choice',
          id: 'mistral-region',
          label: 'Where Mistral runs',
          value: 'auto',
          options: [
            {
              value: 'auto',
              label: 'Anywhere',
            },
            {
              value: 'eu',
              label: 'Europe',
              hint: '+10%',
            },
            {
              value: 'us',
              label: 'United States',
              hint: '+10%',
            },
          ],
        },
        {
          kind: 'choice',
          id: 'images',
          label: 'Draws',
          value: null,
          options: [],
          disabled: 'Add OpenAI to draw.',
        },
      ],
    },
  ],
};
