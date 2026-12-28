import {
  type ActivityDetails,
  type FileVisibility,
  MAX_STORED_FILE_BYTES,
  type StoredFile,
} from '@ismou-workspace/contracts';
import { uploadTooLarge } from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import type { RecordActivity } from '../activity/activity-log.service';
import { publicFileUrl } from './public-file-url';
import type {
  StoredFileContent,
  StoredFileRecord,
  StoredFileRepository,
} from './stored-file.repository';

/** Owner of the core's own files (account avatars). Apps are owners by their id, a UUID. */
export const CORE_FILE_OWNER = 'core';

/** A MIME type as browsers declare it (`type/subtype`, optional parameters), nothing else. */
const CONTENT_TYPE_PATTERN = /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*(;[ -~]*)?$/i;
const UNKNOWN_CONTENT_TYPE = 'application/octet-stream';

/** The declared type of a file, if it looks like one: it is stored, never trusted. */
function declaredContentType(file: Blob): string {
  const declared = file.type.trim();
  return declared.length <= 255 && CONTENT_TYPE_PATTERN.test(declared)
    ? declared.toLowerCase()
    : UNKNOWN_CONTENT_TYPE;
}

export interface StorageServiceOptions {
  files: StoredFileRepository;
  coreUrl: string;
  /** Writes to the activity log (never throws). Only apps' files are recorded. */
  recordActivity: RecordActivity;
}

/**
 * The core storage. Every file belongs to an owner (an app, or the core); only its owner reads
 * it through the API or deletes it, while public files are also served to anyone by URL.
 */
export function createStorageService({ files, coreUrl, recordActivity }: StorageServiceOptions) {
  /** The core's own files (avatars) are recorded by the account events instead. */
  const recordAppFile = (
    action: 'storage:file-uploaded' | 'storage:file-deleted',
    owner: string,
    details: ActivityDetails,
  ) => {
    if (owner !== CORE_FILE_OWNER) recordActivity({ action, appId: owner, details });
  };

  const toStoredFile = ({ id, visibility, contentType, size, createdAt }: StoredFileRecord) =>
    ({
      id,
      visibility,
      contentType,
      size,
      createdAt: createdAt.toISOString(),
      publicUrl: visibility === 'public' ? publicFileUrl(coreUrl, id) : null,
    }) satisfies StoredFile;

  const notFound = () => new HTTPException(404, { message: 'File not found.' });

  return {
    /**
     * Keeps the file byte for byte, with its declared type: what it is is the owning app's
     * business. Content is always served inert (see the routes).
     */
    async upload(owner: string, visibility: FileVisibility, file: Blob): Promise<StoredFile> {
      if (file.size > MAX_STORED_FILE_BYTES) throw uploadTooLarge(MAX_STORED_FILE_BYTES);
      const record = files.create({
        owner,
        visibility,
        contentType: declaredContentType(file),
        content: new Uint8Array(await file.arrayBuffer()),
      });
      const stored = toStoredFile(record);
      recordAppFile('storage:file-uploaded', owner, {
        fileId: stored.id,
        visibility,
        size: stored.size,
      });
      return stored;
    },

    readOwned(owner: string, fileId: string): StoredFileContent {
      const found = files.findContent(fileId);
      if (found?.file.owner !== owner) throw notFound();
      return found;
    },

    readPublic(fileId: string): StoredFileContent {
      const found = files.findContent(fileId);
      if (found?.file.visibility !== 'public') throw notFound();
      return found;
    },

    /** One of its owner's files, without its content. */
    describeOwned(owner: string, fileId: string): StoredFileRecord {
      const file = files.findById(fileId);
      if (file?.owner !== owner) throw notFound();
      return file;
    },

    /** A public file, without its content. */
    describePublic(fileId: string): StoredFileRecord {
      const file = files.findById(fileId);
      if (file?.visibility !== 'public') throw notFound();
      return file;
    },

    /** `length` bytes of a described file from `start`. */
    readPart(fileId: string, start: number, length: number): Uint8Array {
      return files.readSlice(fileId, start, length);
    },

    /** Another owner's file answers like a missing one: its existence is not revealed. */
    delete(owner: string, fileId: string) {
      if (files.findById(fileId)?.owner !== owner) throw notFound();
      files.delete(fileId);
      recordAppFile('storage:file-deleted', owner, { fileId });
    },

    /** Deletes the file if its owner still has it: for clean-ups, where absence is fine. */
    discard(owner: string, fileId: string) {
      if (files.findById(fileId)?.owner === owner) files.delete(fileId);
    },

    /** The bytes an owner's files take. */
    sizeOf: (owner: string): number => files.sizeOfOwner(owner),

    deleteAllOf(owner: string) {
      files.deleteByOwner(owner);
    },
  };
}

export type StorageService = ReturnType<typeof createStorageService>;
