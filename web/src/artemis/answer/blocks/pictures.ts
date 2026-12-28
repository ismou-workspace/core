import type { ImageAspectRatio, ImageResult } from '@ismou-workspace/artemis-contracts';

/** Each shape of tiles, as a width over a height. */
const RATIOS: Record<ImageAspectRatio, number> = { '1:1': 1, '5:4': 5 / 4, '16:9': 16 / 9 };

/** How far a picture's shape is from the tiles': one of unknown size comes last. */
function misfit({ width, height }: ImageResult, ratio: number): number {
  return width && height ? Math.abs(Math.log(width / height / ratio)) : Number.POSITIVE_INFINITY;
}

/**
 * The pictures a group shows: for each query, the `perQuery` found that best fit the tiles' shape
 * (in the order found when they fit as well); then the first of each query in turn, the second of
 * each, and so on. A picture two queries found shows once.
 */
export function picturesOf(
  found: readonly (readonly ImageResult[])[],
  perQuery: number,
  aspectRatio: ImageAspectRatio,
): ImageResult[] {
  const ratio = RATIOS[aspectRatio];
  const chosen = found.map((images) =>
    [...images].sort((a, b) => misfit(a, ratio) - misfit(b, ratio)).slice(0, perQuery),
  );
  const pictures = new Map<string, ImageResult>();
  for (let rank = 0; rank < perQuery; rank++) {
    for (const images of chosen) {
      const image = images[rank];
      if (image && !pictures.has(image.pictureId)) pictures.set(image.pictureId, image);
    }
  }
  return [...pictures.values()];
}
