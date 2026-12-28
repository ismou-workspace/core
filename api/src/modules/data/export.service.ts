import { once } from 'node:events';
import { PassThrough, Readable } from 'node:stream';
import type { Locale } from '@ismou-workspace/contracts';
import type { ExportFile, Logger } from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import { ZipFile } from 'yazl';
import type { AccountService } from '../accounts/account.service';
import type { AvatarImages } from '../accounts/avatar-images';
import type { RecordActivity } from '../activity/activity-log.service';
import type { AccountDataGateway, AccountDataHolder } from './account-data.gateway';
import { createUniquePaths, filePath, folderName } from './export-names';

const PHOTO_SIDE_PX = 512;
/** The core's own folder of the archive: no app's takes it. */
const CORE_FOLDER = 'Ismou';
const MISSING_FILE = 'NOT EXPORTED.txt';

const MISSING: Record<Locale, (app: string) => string> = {
  en: (app) =>
    `${app} didn't give all of its data: what is beside this file is not everything.\nExport again once ${app} answers.\n`,
  fr: (app) =>
    `${app} n’a pas donné toutes ses données : ce qui est à côté de ce fichier n’est pas tout.\nRecommencez l’export quand ${app} répondra.\n`,
};

export interface ExportServiceOptions {
  gateway: AccountDataGateway;
  accountService: Pick<AccountService, 'getWithPermissions' | 'findPreferences'>;
  avatarImages: Pick<AvatarImages, 'png'>;
  recordActivity: RecordActivity;
  logger: Logger;
}

type Content = ExportFile['content'];

const chunksOf = (content: Content): Iterable<Uint8Array> | AsyncIterable<Uint8Array> => {
  if (typeof content === 'string') return [Buffer.from(content)];
  return content instanceof Uint8Array ? [content] : content;
};

/** Writes one file into the archive as it is read; what was read stays if reading fails. */
async function addFile(
  zip: ZipFile,
  path: string,
  modifiedAt: Date,
  content: Content,
  signal: AbortSignal,
) {
  const file = new PassThrough();
  zip.addReadStream(file, path, { mtime: modifiedAt });
  try {
    for await (const chunk of chunksOf(content)) {
      if (!file.write(chunk)) await once(file, 'drain', { signal });
    }
  } finally {
    file.end();
  }
}

/**
 * Everything an account keeps, as one zip built while it is sent: a folder per app holding its
 * files. An app that fails leaves a note in its folder, and the others are written all the same.
 */
export function createExportService({
  gateway,
  accountService,
  avatarImages,
  recordActivity,
  logger,
}: ExportServiceOptions) {
  const running = new Set<string>();

  async function write(
    zip: ZipFile,
    accountId: string,
    holders: AccountDataHolder[],
    signal: AbortSignal,
  ) {
    const unique = createUniquePaths();
    const { account } = accountService.getWithPermissions(accountId);
    const preferences = accountService.findPreferences(accountId);
    const locale = preferences?.locale ?? 'en';
    const add = (path: string, content: Content, modifiedAt = new Date()) =>
      addFile(zip, unique(path), modifiedAt, content, signal);

    const profile = { name: account.name, email: account.email, preferences };
    await add(`${CORE_FOLDER}/account.json`, `${JSON.stringify(profile, null, 2)}\n`);
    await add(`${CORE_FOLDER}/photo.png`, await avatarImages.png(accountId, PHOTO_SIDE_PX));

    const folders = createUniquePaths();
    folders(CORE_FOLDER);
    for (const holder of holders) {
      if (!holder.export) continue;
      const folder = folders(folderName(holder.name));
      try {
        for await (const file of holder.export(signal)) {
          await add(`${folder}/${filePath(file.path)}`, file.content, file.modifiedAt);
        }
      } catch (error) {
        signal.throwIfAborted();
        logger.warn({ err: error, appId: holder.id }, 'An app did not finish its export');
        await add(`${folder}/${MISSING_FILE}`, MISSING[locale](holder.name));
      }
    }
    zip.end();
  }

  return {
    /** Whether the account has an export under way. */
    running: (accountId: string) => running.has(accountId),

    /** The archive, written as it is read. One at a time for an account. */
    start(accountId: string): ReadableStream<Uint8Array> {
      if (running.has(accountId)) {
        throw new HTTPException(409, { message: 'An export is already running.' });
      }
      const holders = gateway.holdersOf(accountId);
      const zip = new ZipFile();
      const output = zip.outputStream as PassThrough;
      const left = new AbortController();
      running.add(accountId);
      // Sent whole, or left by whoever was reading it.
      output.once('close', () => {
        running.delete(accountId);
        left.abort();
      });
      zip.on('error', (error) => output.destroy(error as Error));
      recordActivity({ action: 'account:data-exported', accountId });
      write(zip, accountId, holders, left.signal).catch((error: unknown) => {
        if (!left.signal.aborted) logger.error({ err: error }, 'An export failed');
        output.destroy(error as Error);
      });
      return Readable.toWeb(output) as ReadableStream<Uint8Array>;
    },
  };
}

export type ExportService = ReturnType<typeof createExportService>;
