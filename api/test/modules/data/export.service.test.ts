import { execFileSync } from 'node:child_process';
import { createWriteStream, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ExportFile } from '@ismou-workspace/server-kit';
import { createSilentLogger, tarStream } from '@ismou-workspace/server-kit';
import { describe, expect, it } from 'vitest';
import {
  type AccountDataHolder,
  createAccountDataGateway,
} from '../../../src/modules/data/account-data.gateway';
import { createExportService } from '../../../src/modules/data/export.service';

const PICTURE = new Uint8Array([1, 2, 3]);

const exportOf = (holders: AccountDataHolder[]) =>
  createExportService({
    gateway: { holdersOf: () => holders },
    accountService: {
      getWithPermissions: () => ({
        account: { name: 'Ada', email: 'ada@example.com' } as never,
        permissions: [],
      }),
      findPreferences: () => undefined,
    },
    avatarImages: { png: async () => PICTURE },
    recordActivity: () => {},
    logger: createSilentLogger(),
  });

describe('an export', () => {
  it('gives up on an app that stops sending, and notes it', async () => {
    const files = async function* (): AsyncGenerator<ExportFile> {
      yield { path: 'a.md', modifiedAt: new Date(), size: 1, content: 'a' };
      await new Promise(() => {});
    };
    const body = Readable.toWeb(Readable.from(tarStream(files()))) as ReadableStream;
    const gateway = createAccountDataGateway({
      // The body errors once the call is given up, as `fetch`'s does.
      fetch: async (_url, init) => {
        const passed = new TransformStream();
        body.pipeTo(passed.writable, { signal: init?.signal ?? undefined }).catch(() => {});
        return new Response(passed.readable);
      },
      signer: { sign: async () => 'token' },
      appService: {
        list: () =>
          [{ id: 'notes', name: 'Notes', iconUrl: '', url: 'http://notes.test' }] as never,
        find: () => ({ manifest: { accountData: ['export'] } }) as never,
      },
      consents: { exists: () => true },
      exportStallMs: 200,
    });

    const zip = Buffer.from(
      await new Response(exportOf(gateway.holdersOf('ada')).start('ada')).arrayBuffer(),
    );

    expect(zip.includes('Notes/a.md')).toBe(true);
    expect(zip.includes('Notes/NOT EXPORTED.txt')).toBe(true);
  });

  // Minutes of CPU: `SLOW_TESTS=1 pnpm test`.
  it.runIf(process.env.SLOW_TESTS)(
    'streams a file over 4 GB in little memory, into a zip other tools open',
    { timeout: 10 * 60_000 },
    async () => {
      const size = 4_200 * 1024 * 1024;
      const service = exportOf([
        {
          id: 'drive',
          name: 'Drive',
          iconUrl: '',
          export: async function* () {
            const block = new Uint8Array(1024 * 1024);
            yield {
              path: 'zeros.bin',
              modifiedAt: new Date(),
              size,
              content: (async function* () {
                for (let left = size; left > 0; left -= block.length) {
                  yield left < block.length ? block.subarray(0, left) : block;
                }
              })(),
            };
          },
        },
      ]);
      const folder = mkdtempSync(join(tmpdir(), 'ismou-export-'));
      const path = join(folder, 'export.zip');
      const before = process.memoryUsage.rss();
      let peak = before;
      const watching = setInterval(() => {
        peak = Math.max(peak, process.memoryUsage.rss());
      }, 100);

      try {
        await pipeline(Readable.fromWeb(service.start('ada') as never), createWriteStream(path));

        expect(peak - before).toBeLessThan(200 * 1024 * 1024);
        execFileSync('unzip', ['-tqq', path]);
        expect(execFileSync('unzip', ['-l', path], { encoding: 'utf8' })).toContain(`${size}  `);
      } finally {
        clearInterval(watching);
        rmSync(folder, { recursive: true, force: true });
      }
    },
  );
});
