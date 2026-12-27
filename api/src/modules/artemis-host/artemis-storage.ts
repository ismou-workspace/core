import { ARTEMIS_APP_ID, type CoreStorageClient } from '../artemis/platform';
import type { StorageService } from '../storage/storage.service';

/** Artemis's files on the core storage, owned by it. */
export function createArtemisStorage(storage: StorageService): CoreStorageClient {
  return {
    upload: ({ file, visibility }) => storage.upload(ARTEMIS_APP_ID, visibility, file),
    async read(fileId) {
      const { file, content } = storage.readOwned(ARTEMIS_APP_ID, fileId);
      return new Response(new Uint8Array(content), {
        headers: { 'content-type': file.contentType },
      });
    },
    async delete(fileId) {
      storage.discard(ARTEMIS_APP_ID, fileId);
    },
  };
}
