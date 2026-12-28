import { type ImageGroupBlock, MAX_IMAGE_RESULTS } from '@ismou-workspace/artemis-contracts';
import { pictureUrl, useImageSearches } from '@ismou-workspace/artemis-contracts/client';
import { ImageAnswer, RichBlock } from '@ismou-workspace/ui/rich';
import { siteOf } from '../answer-markdown';
import { useAnswerMessages } from '../translations';
import { picturesOf } from './pictures';

/** Pictures of one subject, found on the web: none found, none shown. */
export function ImagesBlock({ block }: { block: ImageGroupBlock }) {
  const t = useAnswerMessages();
  // A search gives its most pictures at once: the group picks those that fit its tiles.
  const searches = useImageSearches(block.queries, MAX_IMAGE_RESULTS);
  if (searches.some((search) => search.isPending)) return <RichBlock coming={t.findingImages} />;
  const images = picturesOf(
    searches.map((search) => search.data ?? []),
    block.perQuery,
    block.aspectRatio,
  );
  if (images.length === 0) return null;
  return (
    <ImageAnswer
      images={images.map((image) => ({
        id: image.pictureId,
        src: pictureUrl(image.pictureId),
        alt: image.title,
        site: siteOf(image.pageUrl),
        page: image.pageUrl,
      }))}
    />
  );
}
