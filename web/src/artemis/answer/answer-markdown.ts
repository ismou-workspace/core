import {
  type ConversationFile,
  type EntityCardData,
  FILE_LINK_SCHEME,
  type Source,
  sandboxLinkPath,
  THING_LINK_SCHEME,
} from '@ismou-workspace/artemis-contracts';
import { cardKeyOf, faviconUrl, fileContentUrl } from '@ismou-workspace/artemis-contracts/client';
import type { TextSource } from '@ismou-workspace/ui/rich';

/* What the model wrote, made into what may be shown: its citations, links to things and files. */

/** Characters a URL may hold that a regular expression reads as its own syntax. */
const REGEXP_SYNTAX = /[.*+?^${}()|[\]\\]/g;

/**
 * Takes out what the model writes around the sources it cites: the parentheses wrapping a link
 * to a source, and the commas between several.
 */
export function unwrapCitations(markdown: string, sourceUrls: Iterable<string>): string {
  const urls = [...sourceUrls];
  if (urls.length === 0) return markdown;
  const alternatives = urls.map((url) => url.replace(REGEXP_SYNTAX, '\\$&')).join('|');
  const link = `\\[[^\\]\\n]*\\]\\(<?(?:${alternatives})>?\\)`;
  return markdown
    .replace(new RegExp(`(${link})\\s*,\\s*(?=${link})`, 'g'), '$1 ')
    .replace(new RegExp(`\\(\\s*((?:${link})(?:\\s+${link})*)\\s*\\)`, 'g'), '$1');
}

/** Stands for the `!` of a picture that may be loaded, while all the others are taken out. */
const SHOWN = '\uE000';

/** A Markdown link or picture: `!`, its words, its address. */
const LINK = /(!?)\[((?:\\.|[^\]\\])*)\]\((<[^>\n]*>|[^)\s]+)\)/g;

/** The file of the conversation a link points at, `null` when it is none of them (yet). */
export function linkedFile(
  url: string,
  files: ReadonlyMap<string, ConversationFile>,
): ConversationFile | null | undefined {
  if (url.startsWith(FILE_LINK_SCHEME)) {
    let name = url.slice(FILE_LINK_SCHEME.length);
    try {
      name = decodeURIComponent(name);
    } catch {
      // A `%` of the name itself: it stands as written.
    }
    return files.get(name) ?? null;
  }
  const path = sandboxLinkPath(url);
  return path === undefined ? undefined : (files.get(path) ?? null);
}

export interface FileReference {
  file: ConversationFile;
  label: string;
}

/** The files of a paragraph made of links to them only; none for any other. */
export function fileReferencesOf(
  markdown: string,
  files: ReadonlyMap<string, ConversationFile>,
): FileReference[] | undefined {
  const found: FileReference[] = [];
  for (const line of markdown.split('\n')) {
    const item = line.trim().replace(/^(?:[-*+]|\d+[.)])\s+/, '');
    if (item === '') continue;
    const matches = [...item.matchAll(LINK)];
    if (matches.length !== 1 || matches[0]?.[0] !== item) return undefined;
    const [, , label = '', url = ''] = matches[0];
    const file = linkedFile(url.replace(/^<|>$/g, ''), files);
    if (!file) return undefined;
    found.push({ file, label });
  }
  return found.length > 0 ? found : undefined;
}

const hostnameOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
};

/** The site of an address, as sources and pictures name it. */
export const siteOf = hostnameOf;

/**
 * An answer's paragraph ready to draw, with the pills it shows. Links to things open what their
 * card names, links to files their content; no picture of another site is ever loaded (it would
 * tell that site who reads the answer).
 */
export function prepareMarkdown(
  markdown: string,
  {
    sources,
    files,
    cards,
  }: {
    sources: ReadonlyMap<string, Source>;
    files: ReadonlyMap<string, ConversationFile>;
    cards: readonly EntityCardData[];
  },
): { markdown: string; sources: TextSource[] } {
  const pills = new Map<string, TextSource>(
    [...sources.keys()].map((url) => [url, { url, name: hostnameOf(url), icon: faviconUrl(url) }]),
  );
  const byKey = new Map(cards.map((card) => [cardKeyOf(card.ref, card.occurrence), card]));
  // Only this function writes the marker: one the model wrote would load its picture.
  const written = unwrapCitations(markdown.replaceAll(SHOWN, ''), sources.keys()).replace(
    LINK,
    (whole, picture: string, label: string, address: string) => {
      const url = address.replace(/^<|>$/g, '');
      if (url.startsWith(THING_LINK_SCHEME)) {
        const [ref = '', start] = url.slice(THING_LINK_SCHEME.length).split('?start=');
        const card = byKey.get(cardKeyOf(ref, start ?? null));
        if (!card?.url) return label;
        pills.set(card.url, { url: card.url, name: label, icon: undefined });
        return `[${label}](<${card.url}>)`;
      }
      const file = linkedFile(url, files);
      if (file === null) return label;
      if (file) return `${picture && SHOWN}[${label}](<${fileContentUrl(file.id)}>)`;
      return picture ? `[${label}](${address})` : whole;
    },
  );
  // A picture written any other way becomes a link: nothing is loaded by itself.
  const safe = written.replace(/!+\[/g, '[').replaceAll(SHOWN, '!');
  return { markdown: safe, sources: [...pills.values()] };
}
