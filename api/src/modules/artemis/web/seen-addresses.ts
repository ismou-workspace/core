/*
 * The addresses Artemis may fetch for the model. An address is a way out: once something private
 * was read, one the model wrote itself could carry it away. Only addresses the person wrote, or
 * the web search gave, are fetched then.
 */

const ADDRESS = /https?:\/\/[^\s<>"'`\\]+/gi;

/** Punctuation that ends a sentence or a bracket, not an address. */
const TRAILING = /[.,;:!?)\]}*_]$/;

const count = (text: string, character: string) => text.split(character).length - 1;

/** An address without what follows it in its sentence; a bracket it opened stays closed. */
function trimmed(found: string): string {
  let address = found;
  while (TRAILING.test(address)) {
    if (address.endsWith(')') && count(address, '(') >= count(address, ')')) break;
    address = address.slice(0, -1);
  }
  return address;
}

/** An address as it is compared: without its fragment; `undefined` when it isn't one of the web. */
export function normalizeAddress(address: string): string | undefined {
  try {
    const url = new URL(address);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
    url.hash = '';
    return url.href;
  } catch {
    return undefined;
  }
}

/** The addresses written in a text. */
export function addressesIn(text: string): string[] {
  return [...text.matchAll(ADDRESS)].flatMap(([found]) => normalizeAddress(trimmed(found)) ?? []);
}

export function createSeenAddresses(keep?: (address: string) => void) {
  const seen = new Set<string>();
  return {
    add(address: string): void {
      const normal = normalizeAddress(address);
      if (!normal || seen.has(normal)) return;
      seen.add(normal);
      keep?.(normal);
    },
    has(address: string): boolean {
      const normal = normalizeAddress(address);
      return normal !== undefined && seen.has(normal);
    },
  };
}

export type SeenAddresses = ReturnType<typeof createSeenAddresses>;
