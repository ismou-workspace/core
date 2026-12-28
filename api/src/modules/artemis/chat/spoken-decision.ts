/*
 * A short message sent while an approval is open answers it, when it is one of these whole
 * messages and nothing else. The list is read from the person's words, never from the model's.
 */

const ALLOW: ReadonlySet<string> = new Set([
  'yes',
  'yep',
  'ok',
  'okay',
  'go',
  'go ahead',
  'send it',
  'do it',
  'oui',
  'ouais',
  'd accord',
  'vas y',
  'allez y',
  'envoie',
  'envoie le',
  'fais le',
]);

const DENY: ReadonlySet<string> = new Set([
  'no',
  'nope',
  'don t',
  'stop',
  'non',
  'annule',
  'laisse',
]);

/** A message without its case, accents and punctuation. */
const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

export function spokenDecision(text: string): 'allow' | 'deny' | undefined {
  const words = plain(text);
  if (ALLOW.has(words)) return 'allow';
  return DENY.has(words) ? 'deny' : undefined;
}
