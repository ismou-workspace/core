import type { UsageAnswer } from '@ismou-workspace/contracts';
import type { ExportFile } from '@ismou-workspace/server-kit';
import type { ConversationService } from './conversations/conversation.service';
import type { ConversationFileService } from './files/conversation-file.service';
import type { MemoryService } from './memory/memory.service';
import type { ArtemisPlatform } from './platform';

export interface AccountDataOptions {
  conversations: Pick<ConversationService, 'list' | 'export'>;
  files: Pick<ConversationFileService, 'listByAccount' | 'content'>;
  memory: Pick<MemoryService, 'stored' | 'get'>;
  preferences: ArtemisPlatform['preferences'];
}

/** A name as a file of the archive takes it: one name, no folder. */
const fileName = (name: string) =>
  [...name.replace(/[\\/\p{Cc}]+/gu, ' ').trim()].slice(0, 100).join('') || 'Artemis';

/** Names a file once in its folder: `Plans.md`, `Plans 2.md`. */
function namer() {
  const taken = new Set<string>();
  return (folder: string, name: string, extension: string) => {
    let path = `${folder}/${name}${extension}`;
    for (let n = 2; taken.has(path.toLowerCase()); n++) {
      path = `${folder}/${name} ${n}${extension}`;
    }
    taken.add(path.toLowerCase());
    return path;
  };
}

const dotted = (name: string) => {
  const at = name.lastIndexOf('.');
  return at > 0 ? [name.slice(0, at), name.slice(at)] : [name, ''];
};

/** What Artemis keeps of an account, as the core's usage and export ask for it. */
export function createAccountData({
  conversations,
  files,
  memory,
  preferences,
}: AccountDataOptions) {
  return {
    /** Whether the account ever used Artemis. */
    has: (accountId: string) =>
      conversations.list(accountId).length > 0 || files.listByAccount(accountId).length > 0,

    async usage(accountId: string): Promise<UsageAnswer> {
      const attached = files.listByAccount(accountId).reduce((total, { size }) => total + size, 0);
      const remembered = (await memory.stored(accountId)).reduce(
        (total, { size }) => total + size,
        0,
      );
      return { bytes: attached + remembered, trashBytes: 0 };
    },

    /** Its conversations as Markdown, its memory, and the files of its conversations. */
    async *export(accountId: string, signal: AbortSignal): AsyncGenerator<ExportFile> {
      const name = namer();
      const { locale } = preferences.of(accountId);
      const written = (path: string, text: string, modifiedAt: Date): ExportFile => {
        const content = Buffer.from(text);
        return { path, modifiedAt, size: content.byteLength, content };
      };
      for (const { id, updatedAt } of conversations.list(accountId)) {
        signal.throwIfAborted();
        const { title, markdown } = conversations.export(accountId, id, {
          name: locale === 'fr' ? 'Vous' : 'You',
          locale,
        });
        yield written(name('conversations', fileName(title), '.md'), markdown, new Date(updatedAt));
      }
      for (const file of await memory.stored(accountId)) {
        signal.throwIfAborted();
        const [base = 'memory', extension = ''] = dotted(fileName(file.name));
        const { content } = await memory.get(accountId, file.name);
        yield written(name('memory', base, extension), content, new Date(file.updatedAt));
      }
      for (const record of files.listByAccount(accountId)) {
        signal.throwIfAborted();
        const [base = 'file', extension = ''] = dotted(fileName(record.name));
        const content = await files.content(record);
        yield {
          path: name('files', base, extension),
          modifiedAt: record.createdAt,
          size: content.byteLength,
          content,
        };
      }
    },
  };
}
