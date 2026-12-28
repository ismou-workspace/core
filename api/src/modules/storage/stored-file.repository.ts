import { createHash } from 'node:crypto';
import type { FileVisibility } from '@ismou-workspace/contracts';
import { eq, sql } from 'drizzle-orm';
import type { CoreDatabase } from '../../database/core-database';
import { storedFiles } from './stored-file.entity';

/** A stored file without its content. */
export interface StoredFileRecord {
  id: string;
  owner: string;
  visibility: FileVisibility;
  contentType: string;
  size: number;
  createdAt: Date;
  /** SHA-256 of the content. */
  hash: string;
}

export interface StoredFileContent {
  file: StoredFileRecord;
  content: Uint8Array;
}

export interface NewStoredFile {
  owner: string;
  visibility: FileVisibility;
  contentType: string;
  content: Uint8Array;
}

const recordColumns = {
  id: storedFiles.id,
  owner: storedFiles.owner,
  visibility: storedFiles.visibility,
  contentType: storedFiles.contentType,
  size: storedFiles.size,
  createdAt: storedFiles.createdAt,
  hash: storedFiles.hash,
};

/**
 * The storage backend of the core: SQLite BLOBs. Services only depend on this shape, so an
 * object storage (S3) can replace it without touching them.
 */
export function createStoredFileRepository(database: CoreDatabase) {
  return {
    create({ content, ...file }: NewStoredFile): StoredFileRecord {
      return database
        .insert(storedFiles)
        .values({
          ...file,
          content: Buffer.from(content),
          size: content.byteLength,
          hash: createHash('sha256').update(content).digest('hex'),
          createdAt: new Date(),
        })
        .returning(recordColumns)
        .get();
    },

    findById(id: string): StoredFileRecord | undefined {
      return database.select(recordColumns).from(storedFiles).where(eq(storedFiles.id, id)).get();
    },

    findContent(id: string): StoredFileContent | undefined {
      const row = database.select().from(storedFiles).where(eq(storedFiles.id, id)).get();
      if (!row) return undefined;
      const { content, ...file } = row;
      return { file, content };
    },

    /** `length` bytes of the content from `start`: SQLite reads that part alone. */
    readSlice(id: string, start: number, length: number): Uint8Array {
      const row = database
        .select({
          // `substr` counts from 1.
          part: sql<Buffer>`substr(${storedFiles.content}, ${start + 1}, ${length})`,
        })
        .from(storedFiles)
        .where(eq(storedFiles.id, id))
        .get();
      return row?.part ?? new Uint8Array();
    },

    /** The bytes its files take together. */
    sizeOfOwner(owner: string): number {
      const row = database
        .select({ bytes: sql<number>`coalesce(sum(${storedFiles.size}), 0)` })
        .from(storedFiles)
        .where(eq(storedFiles.owner, owner))
        .get();
      return row?.bytes ?? 0;
    },

    delete(id: string) {
      database.delete(storedFiles).where(eq(storedFiles.id, id)).run();
    },

    deleteByOwner(owner: string) {
      database.delete(storedFiles).where(eq(storedFiles.owner, owner)).run();
    },
  };
}

export type StoredFileRepository = ReturnType<typeof createStoredFileRepository>;
