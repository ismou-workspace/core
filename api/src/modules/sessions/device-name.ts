import Bowser from 'bowser';

/** What a user agent says of a browser; `null` for what it doesn't. */
export interface DeviceName {
  browser: string | null;
  system: string | null;
}

export function deviceNameOf(userAgent: string): DeviceName {
  // Bowser refuses an empty one.
  if (!userAgent) return { browser: null, system: null };
  const { browser, os } = Bowser.parse(userAgent);
  return { browser: browser.name || null, system: os.name || null };
}
