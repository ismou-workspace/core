import { on } from 'node:events';
import { Readable } from 'node:stream';
import type { ExportFile } from '@ismou-workspace/server-kit';
import { Parser, type ReadEntry } from 'tar';

const FILE_TYPES = new Set(['File', 'OldFile', 'ContiguousFile']);

/**
 * The files of a tar, as it arrives: each one's content must be read before the next is given.
 * Fails, the file being read with it, when the tar is cut short or isn't one.
 */
export async function* tarFiles(chunks: AsyncIterable<Uint8Array>): AsyncGenerator<ExportFile> {
  const source = Readable.from(chunks, { objectMode: false });
  const parser = new Parser({ strict: true });
  let reading: ReadEntry | undefined;
  // Whoever is reading a file is told too: its end won't come.
  const fail = (error: unknown) => reading?.listenerCount('error') && reading.emit('error', error);
  parser.on('error', fail);
  source.on('error', (error) => parser.emit('error', error));
  const entries = on(parser, 'entry', { close: ['end'] }) as AsyncIterable<[ReadEntry]>;
  source.pipe(parser as unknown as NodeJS.WritableStream);
  try {
    for await (const [entry] of entries) {
      if (!FILE_TYPES.has(entry.type)) {
        entry.resume();
        continue;
      }
      reading = entry;
      yield {
        path: entry.path,
        modifiedAt: entry.mtime ?? new Date(),
        size: entry.size,
        content: entry as AsyncIterable<Buffer>,
      };
    }
  } finally {
    source.destroy();
  }
}
