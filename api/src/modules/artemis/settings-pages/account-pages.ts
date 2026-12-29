import type { SettingsCall, SettingsDefinition } from '@ismou-workspace/app-server';
import {
  MAX_MEMORY_FILE_LENGTH,
  MAX_SKILL_BYTES,
  MEMORY_PERSONA_FILE,
  MEMORY_PROFILE_FILE,
  RESPONSE_LENGTHS,
  type ResponseLength,
} from '@ismou-workspace/artemis-contracts';
import {
  modelToolName,
  type SettingsField,
  type SettingsListItem,
  type SettingsPage,
} from '@ismou-workspace/contracts';
import { FieldError } from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import type { ConversationService } from '../conversations/conversation.service';
import type { EntityCatalogService } from '../entities/entity-catalog';
import type { MemoryService } from '../memory/memory.service';
import type { PolicyService } from '../policy/policy.service';
import { isOutward } from '../policy/tool-policy';
import type { EffectSettings } from '../preferences/account-preference.entity';
import type { PreferencesService } from '../preferences/preferences.service';
import type { SkillService } from '../skills/skill.service';
import { ACCOUNT_WORDS, type AccountWords } from './account-messages';

/*
 * Artemis's settings of a person, in the platform's settings format: her memory, her skills, what
 * she may do without asking, and how she answers. The core draws them.
 */

export interface AccountPagesOptions {
  memory: Pick<
    MemoryService,
    'list' | 'get' | 'write' | 'rewrite' | 'forget' | 'restore' | 'forgetAll'
  >;
  skills: Pick<SkillService, 'list' | 'upload' | 'setEnabled' | 'delete' | 'restore'>;
  /** Whether accounts have a computer: skills live on it. */
  computers: () => boolean;
  preferences: Pick<PreferencesService, 'get' | 'update'>;
  policy: Pick<
    PolicyService,
    'effects' | 'setEffects' | 'alwaysAllowed' | 'allowAlways' | 'askAgain'
  >;
  conversations: Pick<ConversationService, 'list' | 'export' | 'deleteOwnedBy'>;
  catalog: Pick<EntityCatalogService, 'current'>;
}

/** Who the pages are drawn for. */
export interface SettingsAccount {
  accountId: string;
  name: string;
  /** Whether it administers the platform's apps. */
  administrator: boolean;
}

/** The files of memory that are always there: cleared, never forgotten one by one. */
const KEPT_FILES: readonly string[] = [MEMORY_PERSONA_FILE, MEMORY_PROFILE_FILE];

const EXCERPT_LENGTH = 120;

/** Effects, in the order the page asks about them, and their words. */
const EFFECT_FIELDS = [
  ['send', 'eSend'],
  ['invite', 'eInvite'],
  ['share', 'eShare'],
  ['change', 'eChange'],
  ['trash', 'eTrash'],
] as const;

/** A topic's title: the `# Title` it starts with, else its file's name. */
export function topicTitleOf(name: string, content: string, words: AccountWords): string {
  if (name === MEMORY_PERSONA_FILE) return words.persona;
  if (name === MEMORY_PROFILE_FILE) return words.profile;
  return /^# +(.+)/.exec(content)?.[1]?.trim() || name.replace(/\.md$/i, '');
}

/** The file a new topic is kept in, named after its title. */
export function topicFileOf(title: string, taken: readonly string[]): string {
  const name =
    title
      .normalize('NFC')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80) || 'topic';
  let file = `${name}.md`;
  for (let n = 2; taken.includes(file); n++) file = `${name}-${n}.md`;
  return file;
}

/** A topic's tile: her personality, what she knows of you, any other topic. */
function topicIconOf(file: string): string {
  if (file === MEMORY_PERSONA_FILE) return 'smiley';
  if (file === MEMORY_PROFILE_FILE) return 'user';
  return 'file-text';
}

const excerptOf = (content: string) =>
  [
    ...content
      .replace(/^# .*\n?/, '')
      .replace(/\s+/g, ' ')
      .trim(),
  ]
    .slice(0, EXCERPT_LENGTH)
    .join('');

export function accountPages(
  options: AccountPagesOptions,
  { accountId, name, administrator }: SettingsAccount,
): SettingsDefinition {
  const { memory, skills, computers, preferences, policy, conversations, catalog } = options;

  const dated = (date: string | Date, { locale }: SettingsCall) =>
    new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(date));

  async function topics({ locale }: SettingsCall) {
    const words = ACCOUNT_WORDS[locale];
    const files = await memory.list(accountId);
    const read = await Promise.all(
      files.map(async (file) => {
        const { content } = await memory.get(accountId, file.name);
        return { name: file.name, title: topicTitleOf(file.name, content, words), content };
      }),
    );
    const rank = (file: string) => {
      const at = KEPT_FILES.indexOf(file);
      return at === -1 ? KEPT_FILES.length : at;
    };
    return read.sort(
      (a, b) => rank(a.name) - rank(b.name) || a.title.localeCompare(b.title, locale),
    );
  }

  async function skillList() {
    return computers() ? await skills.list(accountId) : [];
  }

  function toggle(id: string, label: string, value: boolean, hint?: string): SettingsField {
    return { kind: 'toggle', id, label, value, ...(hint && { hint }) };
  }

  async function mainPage(call: SettingsCall): Promise<SettingsPage> {
    const words = ACCOUNT_WORDS[call.locale];
    const own = preferences.get(accountId);
    const known = await topics(call);
    const listed = await skillList();
    const others = conversations.list(accountId).filter(({ isMain }) => !isMain).length;
    const lengths: Record<ResponseLength, string> = {
      short: words.short,
      normal: words.normal,
      detailed: words.detailed,
    };
    return {
      title: words.title,
      blocks: [
        {
          block: 'list',
          id: 'memory',
          title: words.memory,
          items: known.map(
            ({ name: file, title, content }): SettingsListItem => ({
              id: file,
              title,
              media: { icon: topicIconOf(file) },
              ...(excerptOf(content) && { description: excerptOf(content) }),
              to: { page: 'topic', of: file },
            }),
          ),
          actions: [
            {
              id: 'add-topic',
              label: words.newTopic,
              form: {
                title: words.newTopic,
                text: words.newTopicText,
                submit: words.newTopic,
                blocks: [
                  {
                    block: 'section',
                    fields: [
                      { kind: 'text', id: 'title', label: words.topic, value: '', required: true },
                      {
                        kind: 'text',
                        id: 'content',
                        label: words.topicContent,
                        value: '',
                        lines: 10,
                        maxLength: MAX_MEMORY_FILE_LENGTH,
                        required: true,
                      },
                    ],
                  },
                ],
              },
            },
          ],
        },
        {
          block: 'section',
          title: words.responses,
          fields: [
            {
              kind: 'choice',
              id: 'response-length',
              label: words.length,
              value: own.responseLength,
              options: RESPONSE_LENGTHS.map((value) => ({ value, label: lengths[value] })),
            },
            toggle('show-progress', words.progress, own.showProgress, words.progressHint),
          ],
        },
        {
          block: 'list',
          id: 'abilities',
          title: words.abilities,
          items: [
            {
              id: 'skills',
              title: words.skills,
              media: { icon: 'puzzle-piece' },
              description: listed.length
                ? words.skillsOn(listed.filter(({ enabled }) => enabled).length, listed.length)
                : words.skillsText,
              to: { page: 'skills' },
            },
            {
              id: 'permissions',
              title: words.permissions,
              media: { icon: 'hand' },
              description: words.permissionsText,
              to: { page: 'permissions' },
            },
          ],
        },
        { block: 'notice', tone: 'neutral', title: words.pass, text: words.passText },
        {
          block: 'section',
          title: words.conversations,
          fields: [
            toggle('show-steps', words.steps, own.showSteps, words.stepsHint),
            ...(administrator
              ? [toggle('developer-mode', words.developer, own.developerMode, words.developerHint)]
              : []),
          ],
          actions: [
            { id: 'export', label: words.export, download: true },
            {
              id: 'delete-conversations',
              label: words.deleteConversations,
              tone: 'danger',
              confirm: {
                title: words.deleteTitle,
                text: words.deleteText(others),
                label: words.deleteAll,
              },
            },
            {
              id: 'clear-memory',
              label: words.clear,
              tone: 'danger',
              confirm: {
                title: words.clearTitle,
                text: words.clearText(
                  known.filter(({ name: file }) => !KEPT_FILES.includes(file)).length,
                ),
                label: words.clear,
              },
            },
          ],
        },
      ],
    };
  }

  async function topicPage(call: SettingsCall): Promise<SettingsPage> {
    const words = ACCOUNT_WORDS[call.locale];
    // Her own files are there from the start.
    await memory.list(accountId);
    // A 404 for what the account doesn't keep.
    const file = await memory.get(accountId, call.of ?? '');
    return {
      title: topicTitleOf(file.name, file.content, words),
      revision: `${file.revision}`,
      blocks: [
        {
          block: 'section',
          note: words.topicUpdated(dated(file.updatedAt, call)),
          fields: [
            {
              kind: 'text',
              id: 'content',
              label: words.topicContent,
              value: file.content,
              lines: 20,
              maxLength: MAX_MEMORY_FILE_LENGTH,
            },
          ],
        },
      ],
      ...(!KEPT_FILES.includes(file.name) && {
        actions: [{ id: 'forget', label: words.forget, tone: 'danger' as const }],
      }),
    };
  }

  async function skillsPage(call: SettingsCall): Promise<SettingsPage> {
    const words = ACCOUNT_WORDS[call.locale];
    if (!computers()) {
      return {
        title: words.skills,
        blocks: [
          {
            block: 'notice',
            tone: 'neutral',
            title: words.noComputer,
            text: words.noComputerText,
            ...(administrator && {
              action: {
                id: 'providers',
                label: words.setUp,
                to: { path: '/settings/admin/services/artemis' },
              },
            }),
          },
        ],
      };
    }
    const listed = await skills.list(accountId);
    return {
      title: words.skills,
      description: words.skillsText,
      blocks: [
        {
          block: 'list',
          id: 'skills',
          empty: { title: words.noSkill, text: words.addSkillText },
          items: listed.map((skill) => ({
            id: skill.id,
            title: skill.name,
            ...(skill.description && { description: skill.description }),
            field: toggle('enabled', words.skillOn, skill.enabled),
            actions: [{ id: 'remove-skill', label: words.remove, tone: 'danger' as const }],
          })),
          actions: [
            {
              id: 'add-skill',
              label: words.addSkill,
              form: {
                title: words.addSkill,
                text: words.addSkillText,
                submit: words.addSkill,
                blocks: [
                  {
                    block: 'section',
                    fields: [
                      {
                        kind: 'file',
                        id: 'file',
                        label: words.skillFile,
                        accept: '.zip,.md',
                        maxBytes: MAX_SKILL_BYTES,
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
    };
  }

  /** The tools' names as permissions, by the model's names for them. */
  async function toolLabels({ locale }: SettingsCall): Promise<Map<string, string>> {
    const known = await catalog.current(accountId, { accountId });
    if (known === 'unavailable') return new Map();
    return new Map(
      known.types.flatMap((type) =>
        Object.keys(type.tools).map((tool): [string, string] => {
          const messages = type.messages[locale] ?? type.messages.en;
          return [modelToolName(type.id, tool), messages?.tools?.[tool]?.name ?? tool];
        }),
      ),
    );
  }

  async function permissionsPage(call: SettingsCall): Promise<SettingsPage> {
    const words = ACCOUNT_WORDS[call.locale];
    const effects = policy.effects(accountId);
    const labels = await toolLabels(call);
    return {
      title: words.permissions,
      blocks: [
        {
          block: 'section',
          title: words.before,
          note: words.note,
          fields: EFFECT_FIELDS.map(([effect, label]) => ({
            kind: 'choice' as const,
            id: effect,
            label: words[label],
            value: effects[effect],
            options: [
              { value: 'ask', label: words.askFirst },
              ...(isOutward(effect) ? [{ value: 'decide', label: words.decide }] : []),
              { value: 'allow', label: words.allow },
            ],
          })),
        },
        {
          block: 'list',
          id: 'always',
          title: words.always,
          empty: { title: words.alwaysNone, text: words.alwaysNoneText },
          // A tool whose app is gone shows by its name, to be taken off.
          items: policy.alwaysAllowed(accountId).map(({ tool, createdAt }) => ({
            id: tool,
            title: labels.get(tool) ?? tool,
            description: words.since(dated(createdAt, call)),
            actions: [{ id: 'ask-again', label: words.askAgain }],
          })),
        },
      ],
    };
  }

  const effectField =
    (effect: keyof EffectSettings) =>
    ({ value }: { value: unknown }) => {
      const setting = value === 'allow' || (value === 'decide' && isOutward(effect));
      policy.setEffects(accountId, { [effect]: setting ? value : 'ask' });
    };

  const set = (changed: Partial<ReturnType<PreferencesService['get']>>) => {
    preferences.update(accountId, { ...preferences.get(accountId), ...changed });
  };

  /** Undo of a removal: the same item of the same list. */
  const undo = (action: string, list: string, item: string) => ({
    action,
    call: { in: { list, item }, input: {} },
  });

  const gone = ({ locale }: SettingsCall) =>
    new HTTPException(409, { message: ACCOUNT_WORDS[locale].gone });

  return {
    async overview(call) {
      const words = ACCOUNT_WORDS[call.locale];
      const known = await memory.list(accountId);
      const listed = await skillList().catch(() => []);
      return {
        summary: words.overview(
          known.filter(({ name: file }) => !KEPT_FILES.includes(file)).length,
          listed.filter(({ enabled }) => enabled).length,
        ),
        entries: [
          { label: words.title, page: 'main' },
          { label: words.skills, page: 'skills' },
          { label: words.permissions, page: 'permissions' },
        ],
      };
    },
    pages: {
      main: {
        page: mainPage,
        fields: {
          'response-length': ({ value }) => set({ responseLength: value as ResponseLength }),
          'show-progress': ({ value }) => set({ showProgress: value === true }),
          'show-steps': ({ value }) => set({ showSteps: value === true }),
          'developer-mode': ({ value }) => set({ developerMode: administrator && value === true }),
        },
      },
      topic: {
        page: topicPage,
        fields: {
          content: async ({ value, of, locale }) => {
            const content = String(value);
            if (!content.trim()) {
              throw new FieldError({ content: ACCOUNT_WORDS[locale].noContent });
            }
            await memory.rewrite(accountId, of ?? '', content);
          },
        },
      },
      skills: {
        page: skillsPage,
        fields: {
          'skills/enabled': async ({ value, item }) => {
            await skills.setEnabled(accountId, item ?? '', value === true);
          },
        },
      },
      permissions: {
        page: permissionsPage,
        fields: {
          send: effectField('send'),
          invite: effectField('invite'),
          share: effectField('share'),
          change: effectField('change'),
          trash: effectField('trash'),
        },
      },
    },
    actions: {
      'add-topic': async ({ locale, input }) => {
        const words = ACCOUNT_WORDS[locale];
        const title = String(input.title ?? '').trim();
        const content = String(input.content ?? '').trim();
        if (!title) throw new FieldError({ title: words.noTopic });
        if (!content) throw new FieldError({ content: words.noContent });
        const taken = (await memory.list(accountId)).map((file) => file.name);
        const heading = title.replace(/\s+/g, ' ');
        await memory.write(accountId, topicFileOf(title, taken), `# ${heading}\n\n${content}`);
        return { message: words.added };
      },
      forget: async ({ locale, of = '' }) => {
        const words = ACCOUNT_WORDS[locale];
        const file = await memory.get(accountId, of);
        if (KEPT_FILES.includes(file.name)) {
          throw new HTTPException(404, { message: 'Not found.' });
        }
        await memory.forget(accountId, file.name);
        return {
          message: words.forgotten(topicTitleOf(file.name, file.content, words)),
          undo: undo('restore-topic', 'memory', file.name),
          goTo: { page: 'main' },
        };
      },
      'restore-topic': async (call) => {
        await memory.restore(accountId, call.item ?? '').catch(() => {
          throw gone(call);
        });
        return {};
      },
      'add-skill': async ({ locale, files }) => {
        const file = files.file;
        if (!file) throw new FieldError({ file: ACCOUNT_WORDS[locale].skillFile });
        const before = new Set((await skills.list(accountId)).map(({ id }) => id));
        const skill = await skills.upload(accountId, file);
        const words = ACCOUNT_WORDS[locale];
        return {
          message: before.has(skill.id)
            ? words.skillReplaced(skill.name)
            : words.skillAdded(skill.name),
        };
      },
      'remove-skill': async ({ locale, item = '' }) => {
        await skills.delete(accountId, item);
        return {
          message: ACCOUNT_WORDS[locale].skillDeleted(item),
          undo: undo('restore-skill', 'skills', item),
        };
      },
      'restore-skill': async (call) => {
        await skills.restore(accountId, call.item ?? '').catch(() => {
          throw gone(call);
        });
        return {};
      },
      'ask-again': ({ locale, item = '' }) => {
        policy.askAgain(accountId, item);
        return {
          message: ACCOUNT_WORDS[locale].askAgainDone,
          undo: undo('allow-again', 'always', item),
        };
      },
      'allow-again': ({ item = '' }) => {
        policy.allowAlways(accountId, item);
        return {};
      },
      export: ({ locale }) => {
        const text = conversations
          .list(accountId)
          .map(({ id }) => conversations.export(accountId, id, { name, locale }).markdown)
          .join('\n');
        return new Response(text, {
          headers: {
            'content-type': 'text/markdown; charset=utf-8',
            'content-disposition': 'attachment; filename="artemis.md"',
          },
        });
      },
      'delete-conversations': async ({ locale }) => {
        await conversations.deleteOwnedBy(accountId);
        return { message: ACCOUNT_WORDS[locale].deleted };
      },
      'clear-memory': async ({ locale }) => {
        await memory.forgetAll(accountId);
        return { message: ACCOUNT_WORDS[locale].cleared };
      },
    },
  };
}
