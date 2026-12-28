import type { Account } from '@ismou-workspace/contracts';
import { faceSvg } from '@ismou-workspace/ui/face';
import { HTTPException } from 'hono/http-exception';
import sharp from 'sharp';

export interface AvatarImagesOptions {
  findAccount: (accountId: string) => Account | undefined;
  /** The bytes of an uploaded avatar (a public file of the core). */
  readFile: (fileId: string) => Uint8Array;
}

/**
 * Accounts' avatars as PNGs, photos and generated faces alike: for clients that draw no
 * generated face themselves (the Android apps).
 */
export function createAvatarImages({ findAccount, readFile }: AvatarImagesOptions) {
  return {
    async png(accountId: string, size: number): Promise<Uint8Array<ArrayBuffer>> {
      const account = findAccount(accountId);
      if (!account) throw new HTTPException(404, { message: 'Account not found.' });
      const { avatar } = account;
      const source =
        avatar.kind === 'generated'
          ? sharp(Buffer.from(faceSvg(avatar.seed, { size })))
          : sharp(readFile(avatar.fileId)).resize(size, size, { fit: 'cover' });
      return new Uint8Array(await source.png().toBuffer());
    },
  };
}

export type AvatarImages = ReturnType<typeof createAvatarImages>;
