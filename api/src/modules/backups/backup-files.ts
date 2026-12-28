import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, link, lstat, mkdir, readdir, stat, utimes } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';

/** A file of a tree, by its path from the root, `/` between names. */
export interface TreeFile {
  path: string;
  size: number;
  modifiedAt: Date;
}

const missing = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT';

/** The files under `root`: links aren't followed, and what goes while listing is left out. */
export async function listFiles(
  root: string,
  skipped: (path: string) => boolean = () => false,
): Promise<TreeFile[]> {
  const entries = await readdir(root, { withFileTypes: true, recursive: true }).catch(
    (error: unknown) => {
      if (missing(error)) return [];
      throw error;
    },
  );
  const files = await Promise.all(
    entries
      .filter((entry) => entry.isFile())
      .map(async (entry) => {
        const full = join(entry.parentPath, entry.name);
        const path = relative(root, full).split(sep).join('/');
        if (skipped(path)) return undefined;
        try {
          const { size, mtime } = await lstat(full);
          return { path, size, modifiedAt: mtime };
        } catch (error) {
          if (missing(error)) return undefined;
          throw error;
        }
      }),
  );
  return files.filter((file) => file !== undefined);
}

/** Filesystems without hard links, or a link across disks. */
const UNLINKABLE = new Set(['EXDEV', 'EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'EMLINK']);

/**
 * `source` copied to `destination`, keeping its date. With `previous`, the same file of an
 * earlier backup (its size and date), that one is linked instead. `false` when the source is gone.
 */
export async function keepFile(
  source: string,
  destination: string,
  previous?: string,
): Promise<boolean> {
  try {
    const current = await stat(source);
    await mkdir(dirname(destination), { recursive: true });
    if (previous && (await unchanged(current, previous))) {
      try {
        await link(previous, destination);
        return true;
      } catch (error) {
        if (!UNLINKABLE.has((error as NodeJS.ErrnoException).code ?? '')) throw error;
      }
    }
    await copyFile(source, destination);
    await utimes(destination, current.atime, current.mtime);
    return true;
  } catch (error) {
    if (missing(error)) return false;
    throw error;
  }
}

async function unchanged(current: { size: number; mtimeMs: number }, previous: string) {
  try {
    const { size, mtimeMs } = await stat(previous);
    // Dates are kept to the millisecond at least.
    return size === current.size && Math.abs(mtimeMs - current.mtimeMs) < 1;
  } catch (error) {
    if (missing(error)) return false;
    throw error;
  }
}

export async function sha256Of(path: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
  return hash.digest('hex');
}
