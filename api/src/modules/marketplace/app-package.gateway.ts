import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import {
  APP_PACKAGE_FILE,
  APP_PACKAGE_FORMAT,
  type AppPackage,
  AppPackageSchema,
} from '@ismou-workspace/contracts';
import { InvalidRepositoryUrlError, repositoryFileUrl } from '@ismou-workspace/core-contracts';
import type { z } from 'zod';

const PACKAGE_TIMEOUT_MS = 10_000;
/** A package file is small: anything larger is not one. */
const MAX_PACKAGE_BYTES = 64 * 1024;
const BUNDLE_TIMEOUT_MS = 5 * 60 * 1000;
/** A bundle holds a server and a web client: anything larger is refused. */
export const MAX_BUNDLE_BYTES = 200 * 1024 * 1024;

/** Why a repository's file could not be read: shown to administrators as it is. */
export class AppPackageUnavailableError extends Error {
  override readonly name = 'AppPackageUnavailableError';
}

export interface AppPackageGatewayOptions {
  /** Outbound HTTP to repositories (the public Internet, never the private network). */
  fetch: typeof globalThis.fetch;
}

function fileUrl(repositoryUrl: string, path: string): string {
  try {
    return repositoryFileUrl(repositoryUrl, path);
  } catch (error) {
    if (error instanceof InvalidRepositoryUrlError) {
      throw new AppPackageUnavailableError(error.message);
    }
    throw error;
  }
}

/** Counts the bytes passing, and stops past `limit`. */
function limitBytes(limit: number) {
  let total = 0;
  return new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      total += chunk.length;
      if (total > limit) {
        callback(new AppPackageUnavailableError('The bundle is too large.'));
        return;
      }
      callback(null, chunk);
    },
  });
}

/** Reads a small JSON file of a repository (`name`, at its root), as JSON. */
export async function readRepositoryJson(
  fetch: typeof globalThis.fetch,
  repositoryUrl: string,
  name: string,
): Promise<unknown> {
  const url = fileUrl(repositoryUrl, name);
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { accept: 'application/json, text/plain' },
      redirect: 'error',
      signal: AbortSignal.timeout(PACKAGE_TIMEOUT_MS),
    });
  } catch {
    throw new AppPackageUnavailableError(`The repository did not answer at ${url}.`);
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new AppPackageUnavailableError(`No ${name} at ${url} (${response.status}).`);
  }
  const text = await response.text();
  if (text.length > MAX_PACKAGE_BYTES) {
    throw new AppPackageUnavailableError(`${name} is too large.`);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new AppPackageUnavailableError(`${name} is not JSON.`);
  }
}

/** Parses what a repository's file says, refused as it says why. */
export function parseRepositoryJson<Schema extends z.ZodType>(
  schema: Schema,
  json: unknown,
  name: string,
): z.infer<Schema> {
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    const [issue] = parsed.error.issues;
    throw new AppPackageUnavailableError(
      `${name} is invalid: ${issue ? `${issue.path.join('.') || '(root)'}: ${issue.message}` : ''}`,
    );
  }
  return parsed.data;
}

/**
 * Downloads a bundle to `file`, refused unless it has the SHA-256 its repository's file
 * (`name`) gives. Release hosts redirect (GitHub to its storage): redirects are followed.
 */
export async function downloadVerified(
  fetch: typeof globalThis.fetch,
  url: string,
  { sha256, name, file }: { sha256: string; name: string; file: string },
): Promise<void> {
  let response: Response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(BUNDLE_TIMEOUT_MS) });
  } catch {
    throw new AppPackageUnavailableError(`The bundle could not be downloaded from ${url}.`);
  }
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new AppPackageUnavailableError(`No bundle at ${url} (${response.status}).`);
  }
  const hash = createHash('sha256');
  const hashing = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      hash.update(chunk);
      callback(null, chunk);
    },
  });
  try {
    await pipeline(
      Readable.fromWeb(response.body),
      limitBytes(MAX_BUNDLE_BYTES),
      hashing,
      createWriteStream(file),
    );
  } catch (error) {
    if (error instanceof AppPackageUnavailableError) throw error;
    throw new AppPackageUnavailableError(`The bundle could not be downloaded from ${url}.`);
  }
  if (hash.digest('hex') !== sha256) {
    throw new AppPackageUnavailableError(
      `The bundle at ${url} is not the one ${name} names (another SHA-256).`,
    );
  }
}

/** Reads the app a repository describes (`APP_PACKAGE_FILE`), and downloads its bundle. */
export function createAppPackageGateway({ fetch }: AppPackageGatewayOptions) {
  return {
    async fetchPackage(repositoryUrl: string): Promise<AppPackage> {
      const json = await readRepositoryJson(fetch, repositoryUrl, APP_PACKAGE_FILE);
      const format = (json as { format?: unknown } | null)?.format ?? 1;
      if (format !== APP_PACKAGE_FORMAT) {
        throw new AppPackageUnavailableError(
          typeof format === 'number' && format > APP_PACKAGE_FORMAT
            ? `${APP_PACKAGE_FILE} is of format ${format}, newer than this Ismou reads (${APP_PACKAGE_FORMAT}): update Ismou first.`
            : `${APP_PACKAGE_FILE} is of format ${String(format)}, packed for an older Ismou: its repository must publish a new release.`,
        );
      }
      return parseRepositoryJson(AppPackageSchema, json, APP_PACKAGE_FILE);
    },

    /** Downloads the package's bundle to `file`, refused unless it has the SHA-256 it names. */
    async downloadBundle(repositoryUrl: string, appPackage: AppPackage, file: string) {
      await downloadVerified(fetch, fileUrl(repositoryUrl, appPackage.bundle.url), {
        sha256: appPackage.bundle.sha256,
        name: APP_PACKAGE_FILE,
        file,
      });
    },
  };
}

export type AppPackageGateway = ReturnType<typeof createAppPackageGateway>;
