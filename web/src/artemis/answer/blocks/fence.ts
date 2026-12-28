export interface Fence {
  /** Its info string's first word, lowercase. */
  language: string;
  body: string;
  /** Its closing fence is there. */
  closed: boolean;
}

/** A fenced block's parts (`answerBubbles` gives it whole, its opening line first). */
export function fenceOf(markdown: string): Fence {
  const lines = markdown.split('\n');
  const [, marker = '```', info = ''] = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(lines[0] ?? '') ?? [];
  const closing = new RegExp(`^ {0,3}\\${marker[0]}{${marker.length},}\\s*$`);
  const closed = lines.length > 1 && closing.test(lines.at(-1) ?? '');
  return {
    language: info.trim().split(/\s+/)[0]?.toLowerCase() ?? '',
    body: lines.slice(1, closed ? -1 : undefined).join('\n'),
    closed,
  };
}
