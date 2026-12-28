import {
  CORE_STORAGE_PATHS,
  FileUploadFieldsSchema,
  type StoredFile,
} from '@ismou-workspace/contracts';
import { validate } from '@ismou-workspace/server-kit';
import { type Context, Hono } from 'hono';
import type { RequireApp } from '../apps/require-app.middleware';
import type { StorageService } from './storage.service';
import type { StoredFileRecord } from './stored-file.repository';
import { limitStorageUploadSize, UploadedFileSchema } from './upload.middleware';

/** A public file never changes (a new upload is a new file): caches may keep it for good. */
const PUBLIC_CACHE_CONTROL = 'public, max-age=31536000, immutable';
/** A private file is relayed by its app after its own checks: never kept along the way. */
const PRIVATE_CACHE_CONTROL = 'private, no-store';
/**
 * Whatever a file holds, it never runs as the core: no scripts, no plugins, no requests, an
 * opaque origin. Pictures still show where they are embedded (the policy is not theirs).
 */
const INERT_CONTENT_POLICY =
  "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'";

const FileUploadFormSchema = FileUploadFieldsSchema.extend({ file: UploadedFileSchema });

/** A part of a file, both ends included. */
interface ByteRange {
  start: number;
  end: number;
}

/**
 * The one range a `Range` header asks of a file of `size` bytes: `bytes=a-b`, `a-` or `-n`.
 * `past` when it starts past the end; `undefined` (the whole file) for anything else, several
 * ranges included.
 */
function rangeOf(header: string | undefined, size: number): ByteRange | 'past' | undefined {
  const [, first = '', last = ''] = /^bytes=(\d*)-(\d*)$/.exec(header ?? '') ?? [];
  if (!first && !last) return undefined;
  if (!first) {
    const length = Math.min(Number(last), size);
    return length ? { start: size - length, end: size - 1 } : 'past';
  }
  const start = Number(first);
  if (last && Number(last) < start) return undefined;
  if (start >= size) return 'past';
  return { start, end: last ? Math.min(Number(last), size - 1) : size - 1 };
}

/** The file, or the part of it asked for (video and sound are read a piece at a time). */
function sendFile(
  context: Context,
  storageService: Pick<StorageService, 'readPart'>,
  file: StoredFileRecord,
  cacheControl: string,
) {
  const etag = `"${file.hash}"`;
  const headers: Record<string, string> = {
    'Accept-Ranges': 'bytes',
    ETag: etag,
    'Content-Type': file.contentType,
    'Cache-Control': cacheControl,
    'Content-Security-Policy': INERT_CONTENT_POLICY,
    'X-Content-Type-Options': 'nosniff',
  };
  // A range of another version of the file is no use: the whole of this one.
  const ifRange = context.req.header('if-range');
  const range =
    ifRange === undefined || ifRange === etag
      ? rangeOf(context.req.header('range'), file.size)
      : undefined;
  if (range === 'past') {
    return context.body(null, 416, { ...headers, 'Content-Range': `bytes */${file.size}` });
  }
  const { start, end } = range ?? { start: 0, end: file.size - 1 };
  if (range) headers['Content-Range'] = `bytes ${start}-${end}/${file.size}`;
  // SQLite hands back Buffers over plain ArrayBuffers: sent as they are, without a copy.
  const content = storageService.readPart(file.id, start, end - start + 1);
  return context.body(content as Uint8Array<ArrayBuffer>, range ? 206 : 200, headers);
}

export interface StorageRoutesOptions {
  storageService: StorageService;
  requireApp: RequireApp;
}

/** Apps manage their files server to server; public files are served to any origin. */
export function createStorageRoutes({ storageService, requireApp }: StorageRoutesOptions) {
  return new Hono()
    .post(
      CORE_STORAGE_PATHS.files,
      requireApp,
      limitStorageUploadSize,
      validate('form', FileUploadFormSchema),
      async (context) => {
        const { file, visibility } = context.req.valid('form');
        const stored = await storageService.upload(context.get('app').id, visibility, file);
        return context.json(stored satisfies StoredFile, 201);
      },
    )

    .get(CORE_STORAGE_PATHS.file, requireApp, (context) => {
      const file = storageService.describeOwned(context.get('app').id, context.req.param('fileId'));
      return sendFile(context, storageService, file, PRIVATE_CACHE_CONTROL);
    })

    .delete(CORE_STORAGE_PATHS.file, requireApp, (context) => {
      storageService.delete(context.get('app').id, context.req.param('fileId'));
      return context.body(null, 204);
    })

    .get(CORE_STORAGE_PATHS.publicFile, (context) =>
      sendFile(
        context,
        storageService,
        storageService.describePublic(context.req.param('fileId')),
        PUBLIC_CACHE_CONTROL,
      ),
    );
}

/** Path prefix of the public files, embeddable by every origin. */
export const PUBLIC_FILES_PREFIX = CORE_STORAGE_PATHS.publicFile.slice(
  0,
  CORE_STORAGE_PATHS.publicFile.indexOf(':'),
);
