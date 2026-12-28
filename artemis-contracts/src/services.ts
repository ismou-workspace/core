import { WebUrlSchema } from '@ismou-workspace/contracts';
import { z } from 'zod';

/** The outside services Artemis reaches, each set by administrators with its key. */
export const SERVICES = [
  'melious',
  'mistral',
  'brave',
  'exa',
  'openai',
  'anthropic',
  'dormice',
  'typesafe',
] as const;

export const ServiceSchema = z.enum(SERVICES);

export type Service = z.infer<typeof ServiceSchema>;

/** The shortest key a service is given. */
export const MIN_SERVICE_KEY_LENGTH = 8;

/**
 * How many keys each outside service takes. Brave Search takes three: one with no credits left
 * hands over to the next, so the credit error only comes when all of them are spent.
 */
export const SERVICE_KEY_LIMITS: Record<Service, number> = {
  melious: 1,
  mistral: 1,
  brave: 3,
  exa: 1,
  openai: 1,
  anthropic: 1,
  dormice: 1,
  typesafe: 1,
};

/** The services an administrator hosts: they are reached at an address set with their key. */
export const SELF_HOSTED_SERVICES: readonly Service[] = ['dormice'];

/** The model providers whose inference administrators may keep to a region, at a higher price. */
export const REGIONAL_SERVICES: readonly Service[] = ['mistral'];

/** Where inference may be kept to; no region chosen (`null`) lets the provider place it. */
export const InferenceRegionSchema = z.enum(['eu', 'us']);

export type InferenceRegion = z.infer<typeof InferenceRegionSchema>;

/** What inference kept to a region costs, times the list price. */
export const REGIONAL_PRICE_FACTOR = 1.1;

/** One key of an outside service, as administrators see it: its key never shows again, its end does. */
export const ServiceKeySchema = z.object({
  id: z.string(),
  /** The last characters of the key, to recognize it. */
  keyHint: z.string(),
  updatedAt: z.iso.datetime(),
});

export type ServiceKey = z.infer<typeof ServiceKeySchema>;

/** One outside service, as administrators see it: its keys in the order Artemis uses them. */
export const ServiceSettingSchema = z.object({
  service: ServiceSchema,
  keys: z.array(ServiceKeySchema),
  /** How many keys the service takes (`SERVICE_KEY_LIMITS`). */
  limit: z.number().int().positive(),
  /** Where a self-hosted service is reached (`SELF_HOSTED_SERVICES`); `null` for the others. */
  url: z.string().nullable(),
  /** Where its inference is kept (`REGIONAL_SERVICES`); `null`: wherever it places it. */
  region: InferenceRegionSchema.nullable(),
});

export type ServiceSetting = z.infer<typeof ServiceSettingSchema>;

/** The outside services that run language models: each one's key gives its models. */
export const MODEL_PROVIDERS = [
  'melious',
  'mistral',
  'openai',
  'anthropic',
] as const satisfies readonly Service[];

export type ModelProviderId = (typeof MODEL_PROVIDERS)[number];

/**
 * Who does a feature: an outside service, or `builtin`, the answering model's own provider (only
 * for web search, which some have).
 */
export const FeatureProviderSchema = z.enum([...SERVICES, 'builtin']);

export type FeatureProvider = z.infer<typeof FeatureProviderSchema>;

/** The model providers that search the web themselves: `builtin` is offered with their models. */
export const BUILTIN_SEARCH_SERVICES: readonly Service[] = ['anthropic', 'melious', 'openai'];

/**
 * What an outside service does for Artemis, besides answering (that is the model chosen): each
 * with those that can, the first of them used until an administrator chooses.
 */
export const FEATURE_PROVIDERS = {
  dictation: ['openai', 'melious'],
  images: ['openai'],
  visuals: ['brave'],
  /** Searching the web and reading pages. A model without its own search gets Brave or Exa. */
  webSearch: ['builtin', 'brave', 'exa'],
  sandbox: ['dormice'],
} as const satisfies Record<string, readonly FeatureProvider[]>;

export type Feature = keyof typeof FEATURE_PROVIDERS;

export const FEATURES = Object.keys(FEATURE_PROVIDERS) as [Feature, ...Feature[]];

export const FeatureSchema = z.enum(FEATURES);

/** Everything a service can do for Artemis: what its provider is offered for. */
export function featuresOf(service: Service): ('chat' | 'reasoning' | Feature)[] {
  const chat = (MODEL_PROVIDERS as readonly Service[]).includes(service) ? (['chat'] as const) : [];
  const router = (REASONING_ROUTERS as readonly Service[]).includes(service)
    ? (['reasoning'] as const)
    : [];
  return [
    ...chat,
    ...router,
    ...FEATURES.filter((feature) => {
      const providers: readonly FeatureProvider[] = FEATURE_PROVIDERS[feature];
      return (
        providers.includes(service) ||
        (providers.includes('builtin') && BUILTIN_SEARCH_SERVICES.includes(service))
      );
    }),
  ];
}

export const FeatureSettingSchema = z.object({
  feature: FeatureSchema,
  /** Those that can do it now. */
  providers: z.array(FeatureProviderSchema),
  /** The one doing it (`null`: none can). */
  selected: FeatureProviderSchema.nullable(),
});

export type FeatureSetting = z.infer<typeof FeatureSettingSchema>;

/** The services that pick how hard a model reasons, message by message. */
export const REASONING_ROUTERS = ['typesafe'] as const satisfies readonly Service[];

/** What a model does for Artemis. */
export const MODEL_ROLES = ['chat'] as const;

export type ModelRole = (typeof MODEL_ROLES)[number];

/** A model's prices per million tokens, as of `asOf` (`YYYY-MM-DD`): read from its provider when it lists them, else Artemis's record. */
export const ModelPriceSchema = z.object({
  currency: z.enum(['USD', 'EUR']),
  input: z.number().nonnegative(),
  output: z.number().nonnegative(),
  cachedInput: z.number().nonnegative().nullable(),
  asOf: z.string(),
});

export type ModelPrice = z.infer<typeof ModelPriceSchema>;

/**
 * A model an administrator can choose, named `provider:id` (`ref`). Conversations keep their ref;
 * one without a provider (`glm-5.3-flash`, from before there were several) is Melious's.
 */
/** How hard a model reasons before answering, from not at all to as much as it can. */
export const REASONING_LEVELS = ['none', 'low', 'medium', 'high', 'xhigh', 'max'] as const;

export type ReasoningLevel = (typeof REASONING_LEVELS)[number];

/** How many of a model's levels are offered: its lowest ones. */
export const OFFERED_REASONING_LEVELS = 3;

/** A level, or `auto`: a decision model picks one for each message (`REASONING_ROUTERS`). */
export const ReasoningChoiceSchema = z.enum([...REASONING_LEVELS, 'auto']);

export type ReasoningChoice = z.infer<typeof ReasoningChoiceSchema>;

export const ModelOptionSchema = z.object({
  ref: z.string(),
  provider: z.enum(MODEL_PROVIDERS),
  name: z.string(),
  /** What can be chosen for it: its lowest levels, then `auto` while a decision model is set. */
  reasoningChoices: z.array(ReasoningChoiceSchema),
  /** How hard it reasons before answering: the choice made for it. */
  reasoning: ReasoningChoiceSchema,
  role: z.enum(MODEL_ROLES),
  /** `null` when the provider publishes none and Artemis has none on record. */
  price: ModelPriceSchema.nullable(),
});

export type ModelOption = z.infer<typeof ModelOptionSchema>;

/** The models the keys set give, and the one chosen for each role (`null`: the first of its role). */
export const ModelSettingsSchema = z.object({
  models: z.array(ModelOptionSchema),
  selected: z.object({ chat: z.string().nullable() }),
});

export type ModelSettings = z.infer<typeof ModelSettingsSchema>;

/** The most pictures one image search gives. */
export const MAX_IMAGE_RESULTS = 8;

export const ImageSearchQuerySchema = z.object({
  query: z.string().trim().min(1).max(200),
  count: z.coerce.number().int().min(1).max(MAX_IMAGE_RESULTS).default(4),
});

/** A picture found on the web: served by Artemis (`picture`), credited to its page. */
export const ImageResultSchema = z.object({
  title: z.string(),
  /** The page it comes from. */
  pageUrl: z.string(),
  pictureId: z.string(),
  thumbnailId: z.string(),
  width: z.number().int().positive().nullable(),
  height: z.number().int().positive().nullable(),
});

export type ImageResult = z.infer<typeof ImageResultSchema>;

export const ProductLookupQuerySchema = z.object({
  name: z.string().trim().min(1).max(200),
  /** The product's page, when the assistant knew it. */
  link: WebUrlSchema.optional(),
});

/** A product's page and picture, as found on the web. */
export const ProductLookupSchema = z.object({
  link: z.string().nullable(),
  pictureId: z.string().nullable(),
});

export type ProductLookup = z.infer<typeof ProductLookupSchema>;

/** A live transcription to open: its secret, good until it expires (Unix seconds). */
export const TranscriptionSessionSchema = z.object({
  secret: z.string().min(1),
  expiresAt: z.number().int(),
});

export type TranscriptionSession = z.infer<typeof TranscriptionSessionSchema>;

/** The longest recording people dictate at once (what Melious takes). */
export const MAX_DICTATION_BYTES = 25 * 1024 * 1024;

/** What the person dictated, as text. */
export const TranscriptionSchema = z.object({ text: z.string() });

export type Transcription = z.infer<typeof TranscriptionSchema>;
