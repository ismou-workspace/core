/** An app's address as people read it: its host, every app having an origin of its own. */
export function appAddress(appUrl: string): string {
  return new URL(appUrl).host;
}
