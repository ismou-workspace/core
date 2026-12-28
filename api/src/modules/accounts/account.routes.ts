import { AvatarImageQuerySchema, CORE_API_PATHS } from '@ismou-workspace/contracts';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import type { AvatarImages } from './avatar-images';

export interface AccountRoutesOptions {
  avatarImages: AvatarImages;
}

/** A changed avatar shows within this long. */
const AVATAR_IMAGE_MAX_AGE_SECONDS = 300;

/** Accounts' pictures, which apps show. */
export function createAccountRoutes({ avatarImages }: AccountRoutesOptions) {
  return new Hono().get(
    CORE_API_PATHS.accountAvatarImage,
    validate('query', AvatarImageQuerySchema),
    async (context) => {
      const { size } = context.req.valid('query');
      const png = await avatarImages.png(context.req.param('accountId'), size);
      return context.body(png, 200, {
        'content-type': 'image/png',
        'cache-control': `public, max-age=${AVATAR_IMAGE_MAX_AGE_SECONDS}`,
      });
    },
  );
}
