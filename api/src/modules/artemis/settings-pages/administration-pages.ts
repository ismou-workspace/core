import type { SettingsCall, SettingsDefinition } from '@ismou-workspace/app-server';
import {
  type Capabilities,
  type Feature,
  type FeatureProvider,
  featuresOf,
  MODEL_PROVIDERS,
  type ModelOption,
  SELF_HOSTED_SERVICES,
  SERVICE_KEY_LIMITS,
  SERVICES,
  type Service,
} from '@ismou-workspace/artemis-contracts';
import type {
  SettingsAction,
  SettingsField,
  SettingsListItem,
  SettingsPage,
} from '@ismou-workspace/contracts';
import { FieldError } from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import type { ModelCatalog } from '../models/model-catalog';
import type { ServiceSettingsService } from '../settings/service-settings.service';
import type { SpendingService } from '../spending/spending.service';
import { ADMINISTRATION_WORDS, type AdministrationWords } from './administration-messages';

/*
 * Artemis's settings of an administrator: the providers and their keys, who answers and who does
 * what, and what a month costs. A key is checked with its provider before it is kept, and is never
 * shown again.
 */

export interface AdministrationPagesOptions {
  services: Pick<
    ServiceSettingsService,
    | 'settings'
    | 'features'
    | 'select'
    | 'update'
    | 'setRegion'
    | 'removeKey'
    | 'restoreKey'
    | 'reorderKeys'
    | 'clear'
    | 'find'
  >;
  models: Pick<ModelCatalog, 'settings' | 'select' | 'selectReasoning'>;
  spending: Pick<SpendingService, 'month' | 'limitCents' | 'setLimitCents'>;
  capabilities: () => Capabilities;
  /** Asks a provider whether a key works: rejects when it doesn't. */
  check(service: Service, key: string, url: string | undefined): Promise<void>;
  /** Something Artemis can do changed: every account is told. */
  changed(): void;
  /** How an account is named. */
  nameOf(accountId: string): string;
}

const SERVICE_NAMES: Record<Service, string> = {
  melious: 'Melious',
  mistral: 'Mistral AI',
  brave: 'Brave Search',
  exa: 'Exa',
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  dormice: 'Dormice',
  typesafe: 'TypeSafe AI',
};

/** The monthly limits offered, in euro cents. */
const LIMITS = [1_000, 2_000, 5_000];

/** The fields of "Who does what", and their features. */
const FEATURE_FIELDS = [
  ['dictation', 'dictation'],
  ['images', 'images'],
  ['visuals', 'visuals'],
  ['web-search', 'webSearch'],
  ['sandbox', 'sandbox'],
] as const satisfies readonly (readonly [string, Feature])[];

const nameOf = (provider: FeatureProvider, words: AdministrationWords) =>
  provider === 'builtin' ? words.builtin : SERVICE_NAMES[provider];

/** What a service does, in words. */
function abilitiesOf(service: Service, words: AdministrationWords): string {
  const labels = {
    chat: words.answers,
    reasoning: words.reasoning,
    dictation: words.dictation,
    images: words.images,
    visuals: words.visuals,
    webSearch: words.webSearch,
    sandbox: words.sandbox,
  };
  return featuresOf(service)
    .map((feature) => labels[feature])
    .join(', ');
}

function serviceOf(id: string | undefined): Service {
  const service = SERVICES.find((each) => each === id);
  if (!service) throw new HTTPException(404, { message: 'No such provider.' });
  return service;
}

export function administrationPages(options: AdministrationPagesOptions): SettingsDefinition {
  const { services, models, spending, capabilities, check, changed } = options;

  const money = (micros: number, { locale }: SettingsCall) =>
    new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR' }).format(
      micros / 1_000_000,
    );

  function priceOf(model: ModelOption, call: SettingsCall): string | undefined {
    const { price } = model;
    if (!price) return undefined;
    const format = new Intl.NumberFormat(call.locale, {
      style: 'currency',
      currency: price.currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
    });
    return ADMINISTRATION_WORDS[call.locale].price(
      format.format(price.input),
      format.format(price.output),
    );
  }

  /** The form asking a service's key (and address, for a self-hosted one). */
  function keyForm(service: Service, words: AdministrationWords, set: boolean) {
    const selfHosted = SELF_HOSTED_SERVICES.includes(service);
    const fields: SettingsField[] = [
      ...(selfHosted
        ? [
            {
              kind: 'text' as const,
              id: 'url',
              label: words.address,
              value: services.find(service)?.url ?? '',
              format: 'url' as const,
              required: true,
            },
          ]
        : []),
      {
        kind: 'secret',
        id: 'key',
        label: selfHosted ? words.token : words.key,
        hint: words.keyHint,
        set,
        required: true,
      },
    ];
    return {
      title: SERVICE_NAMES[service],
      submit: words.save,
      blocks: [{ block: 'section' as const, fields }],
    };
  }

  function addAction(words: AdministrationWords): SettingsAction {
    const unset = services.settings().filter(({ keys }) => keys.length === 0);
    return {
      id: 'add-provider',
      label: words.add,
      ...(unset.length === 0 && { disabled: words.allSet }),
      ...(unset.length > 0 && {
        pick: unset.map(({ service }) => ({
          id: service,
          title: SERVICE_NAMES[service],
          description: abilitiesOf(service, words),
          media: { image: `/providers/${service}.svg` },
          form: keyForm(service, words, false),
        })),
      }),
    };
  }

  /** What stops once a service is removed. */
  function consequenceOf(service: Service, words: AdministrationWords): string {
    const others = services.settings().filter((one) => one.service !== service);
    const answers = (one: Service) => (MODEL_PROVIDERS as readonly Service[]).includes(one);
    if (answers(service)) {
      const another = others.some((one) => answers(one.service) && one.keys.length > 0);
      return another ? words.removeChat : words.removeLast;
    }
    return words.removeOther(abilitiesOf(service, words));
  }

  function providerItems(words: AdministrationWords): SettingsListItem[] {
    return services
      .settings()
      .filter(({ keys }) => keys.length > 0)
      .map(({ service, keys }): SettingsListItem => {
        const several = SERVICE_KEY_LIMITS[service] > 1;
        const room = keys.length < SERVICE_KEY_LIMITS[service];
        return {
          id: service,
          title: SERVICE_NAMES[service],
          description: `${abilitiesOf(service, words)} · ${words.apiKeyEnding(keys[0]?.keyHint ?? '')}`,
          media: { image: `/providers/${service}.svg` },
          actions: [
            ...(room || !several
              ? [
                  {
                    id: 'set-key',
                    label: several ? words.addKey : words.replace,
                    form: keyForm(service, words, !several),
                  },
                ]
              : []),
            {
              id: 'remove-provider',
              label: words.remove,
              tone: 'danger' as const,
              confirm: {
                title: words.removeTitle(SERVICE_NAMES[service]),
                text: consequenceOf(service, words),
                label: words.remove,
              },
            },
          ],
          ...(several && {
            details: [
              {
                block: 'list' as const,
                id: 'keys',
                title: words.keys,
                reorder: true as const,
                items: keys.map((key) => ({
                  id: key.id,
                  title: words.keyEnding(key.keyHint),
                  actions: [{ id: 'remove-key', label: words.removeKey, tone: 'danger' as const }],
                })),
              },
            ],
          }),
        };
      });
  }

  async function answeringFields(call: SettingsCall) {
    const words = ADMINISTRATION_WORDS[call.locale];
    const { models: listed, selected } = await models.settings();
    const current =
      listed.find(({ ref }) => ref === selected.chat) ?? listed.find(({ role }) => role === 'chat');
    const fields: SettingsField[] = [
      {
        kind: 'choice',
        id: 'chat',
        label: words.model,
        value: current?.ref ?? null,
        ...(current && { hint: priceOf(current, call) }),
        ...(listed.length === 0 && { disabled: words.noneText }),
        options: listed.map((model) => {
          const price = priceOf(model, call);
          return {
            value: model.ref,
            label: model.name,
            group: SERVICE_NAMES[model.provider],
            media: { image: `/providers/${model.provider}.svg` },
            ...(price && { hint: price }),
          };
        }),
      },
    ];
    if (current && current.reasoningChoices.length > 1) {
      fields.push({
        kind: 'choice',
        id: 'reasoning',
        label: words.reasoning,
        value: current.reasoning,
        options: current.reasoningChoices.map((value) => ({ value, label: words.levels[value] })),
      });
    }
    if (services.find('mistral')) {
      fields.push({
        kind: 'choice',
        id: 'mistral-region',
        label: words.region,
        hint: words.regionHint,
        value: services.find('mistral')?.region ?? 'auto',
        options: (['auto', 'eu', 'us'] as const).map((value) => ({
          value,
          label: words.regions[value],
        })),
      });
    }
    const dates = listed.flatMap(({ price }) => (price ? [price.asOf] : [])).sort();
    const latest = dates.at(-1);
    return {
      fields,
      note: latest
        ? words.modelNote(
            new Intl.DateTimeFormat(call.locale, { dateStyle: 'long' }).format(new Date(latest)),
          )
        : undefined,
    };
  }

  function featureFields(words: AdministrationWords): SettingsField[] {
    const settings = services.features();
    return FEATURE_FIELDS.map(([id, feature]) => {
      const setting = settings.find((one) => one.feature === feature);
      const providers = setting?.providers ?? [];
      const able = SERVICES.filter((service) => featuresOf(service).includes(feature))
        .map((service) => SERVICE_NAMES[service])
        .join(', ');
      return {
        kind: 'choice' as const,
        id,
        label: words[feature],
        value: setting?.selected ?? null,
        ...(providers.length === 0 && { disabled: words.requires(able) }),
        options: providers.map((provider) => ({
          value: provider,
          label: nameOf(provider, words),
        })),
      };
    });
  }

  function monthSection(call: SettingsCall) {
    const words = ADMINISTRATION_WORDS[call.locale];
    const { costMicros, byAccount, unpriced } = spending.month();
    const limit = spending.limitCents();
    // A limit set by hand shows as one more choice.
    const limits = [...new Set([...LIMITS, ...(limit === null ? [] : [limit])])].sort(
      (a, b) => a - b,
    );
    return {
      block: 'section' as const,
      title: words.month,
      note: [
        words.monthNote,
        ...(unpriced.length > 0 ? [words.notCounted(unpriced.join(', '))] : []),
      ].join(' '),
      fields: [
        { kind: 'info' as const, id: 'cost', label: words.cost, value: money(costMicros, call) },
        ...byAccount
          .filter(({ cost }) => cost > 0)
          .slice(0, 3)
          .map(({ accountId, cost }, index) => ({
            kind: 'info' as const,
            id: `cost-${index + 1}`,
            label: words.including(options.nameOf(accountId)),
            value: money(cost, call),
          })),
        {
          kind: 'choice' as const,
          id: 'monthly-limit',
          label: words.limit,
          hint: words.limitHint,
          value: limit === null ? 'none' : `${limit}`,
          options: [
            { value: 'none', label: words.noLimit },
            ...limits.map((cents) => ({ value: `${cents}`, label: money(cents * 10_000, call) })),
          ],
        },
      ],
    };
  }

  function asleepNotice(words: AdministrationWords) {
    const { asleep } = capabilities();
    if (!asleep) return [];
    const text = {
      'no-key': words.offlineKey,
      provider: words.offlineProvider,
      limit: words.offlineLimit,
    }[asleep];
    return [
      {
        block: 'notice' as const,
        tone: 'warning' as const,
        title: words.offlineTitle,
        text,
        ...(asleep === 'no-key' && { action: addAction(words) }),
      },
    ];
  }

  async function mainPage(call: SettingsCall): Promise<SettingsPage> {
    const words = ADMINISTRATION_WORDS[call.locale];
    const answering = await answeringFields(call);
    return {
      title: words.title,
      blocks: [
        ...asleepNotice(words),
        // With no provider, the notice above carries the one way to add one.
        {
          block: 'list',
          id: 'providers',
          title: words.providers,
          empty: { title: words.none, text: words.noneText },
          items: providerItems(words),
          ...(services.settings().some(({ keys }) => keys.length > 0) && {
            actions: [addAction(words)],
          }),
        },
        {
          block: 'section',
          title: words.who,
          ...(answering.note && { note: answering.note }),
          fields: answering.fields,
        },
        {
          block: 'section',
          title: words.features,
          note: words.hidden,
          fields: featureFields(words),
        },
        monthSection(call),
      ],
    };
  }

  /** Keeps a key once its provider took it: nothing is saved otherwise. */
  async function saveKey(
    service: Service,
    input: Record<string, unknown>,
    { accountId, locale }: SettingsCall,
  ) {
    const key = String(input.key ?? '').trim();
    const url = SELF_HOSTED_SERVICES.includes(service) ? String(input.url ?? '').trim() : undefined;
    const refused = () => new FieldError({ key: ADMINISTRATION_WORDS[locale].keyRefused });
    if (!key) throw refused();
    await check(service, key, url).catch(() => {
      throw refused();
    });
    services.update(service, { key, url }, accountId);
    changed();
    return { message: ADMINISTRATION_WORDS[locale].saved };
  }

  async function currentRef(): Promise<string> {
    const { models: listed, selected } = await models.settings();
    return selected.chat ?? listed.find(({ role }) => role === 'chat')?.ref ?? '';
  }

  const featureField =
    (feature: Feature) =>
    ({ value }: { value: unknown }) => {
      services.select(feature, String(value) as FeatureProvider);
      changed();
    };

  return {
    overview(call) {
      const words = ADMINISTRATION_WORDS[call.locale];
      const set = services.settings().filter(({ keys }) => keys.length > 0);
      return {
        summary: set.map(({ service }) => SERVICE_NAMES[service]).join(', ') || words.none,
        ...(capabilities().asleep && {
          attention: { tone: 'warning' as const, label: words.offline },
        }),
        entries: [{ label: words.title, page: 'main' }],
      };
    },
    pages: {
      main: {
        page: mainPage,
        fields: {
          chat: async ({ value }) => {
            await models.select('chat', String(value));
            changed();
          },
          reasoning: async ({ value }) => {
            await models.selectReasoning(
              await currentRef(),
              String(value) as ModelOption['reasoning'],
            );
          },
          'mistral-region': ({ value }) => {
            services.setRegion('mistral', value === 'auto' ? null : (value as 'eu' | 'us'));
          },
          ...Object.fromEntries(FEATURE_FIELDS.map(([id, feature]) => [id, featureField(feature)])),
          'monthly-limit': ({ value }) => {
            spending.setLimitCents(value === 'none' ? null : Number(value));
            changed();
          },
        },
        orders: {
          keys: ({ items }) => {
            // Brave Search alone takes several keys.
            services.reorderKeys('brave', items);
          },
        },
      },
    },
    actions: {
      'add-provider': ({ pick, input, ...call }) => saveKey(serviceOf(pick), input, call),
      'set-key': ({ item, input, ...call }) => saveKey(serviceOf(item), input, call),
      'remove-provider': ({ item, locale }) => {
        const service = serviceOf(item);
        services.clear(service);
        changed();
        return { message: ADMINISTRATION_WORDS[locale].removed(SERVICE_NAMES[service]) };
      },
      'remove-key': ({ item = '', locale }) => {
        services.removeKey('brave', item);
        changed();
        return {
          message: ADMINISTRATION_WORDS[locale].keyRemoved,
          undo: {
            action: 'restore-key',
            call: { in: { list: 'keys', item }, input: {} },
          },
        };
      },
      'restore-key': ({ item = '' }) => {
        services.restoreKey('brave', item);
        changed();
        return {};
      },
    },
  };
}
