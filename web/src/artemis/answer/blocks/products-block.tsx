import type { ProductGroupBlock } from '@ismou-workspace/artemis-contracts';
import { lookUpProduct, pictureUrl } from '@ismou-workspace/artemis-contracts/client';
import { ProductAnswer } from '@ismou-workspace/ui/rich';
import { useQueries } from '@tanstack/react-query';
import { siteOf } from '../answer-markdown';

/** Products to compare or buy, each with the picture and page found for it. */
export function ProductsBlock({ block }: { block: ProductGroupBlock }) {
  const found = useQueries({
    queries: block.products.map(({ name, link }) => ({
      queryKey: ['visuals', 'product', name, link ?? null],
      queryFn: ({ signal }: { signal: AbortSignal }) => lookUpProduct(name, link, signal),
      staleTime: 60 * 60 * 1000,
      retry: false,
    })),
  });
  return (
    <ProductAnswer
      products={block.products.map((product, index) => {
        const lookup = found[index]?.data;
        const href = product.link ?? lookup?.link ?? undefined;
        return {
          id: `${index}:${product.name}`,
          name: product.name,
          price: product.price ?? '',
          site: href ? siteOf(href) : '',
          ...(href && { href }),
          ...(product.rating !== undefined && { rating: String(product.rating) }),
          ...(lookup?.pictureId && { image: pictureUrl(lookup.pictureId) }),
        };
      })}
    />
  );
}
