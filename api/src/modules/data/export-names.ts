/* The paths of an export, safe to unpack anywhere. */

const clean = (segment: string) => segment.replace(/\p{Cc}/gu, '');

/** A folder of the archive named after an app: one level, and never taken for a drive. */
export const folderName = (name: string) =>
  clean(name)
    .replace(/[\\/:]/g, '_')
    .replace(/^\.+$/, '_')
    .trim() || '_';

/** The path an app gave, kept inside its folder. */
export function filePath(path: string): string {
  const segments = path
    .split(/[\\/]/)
    .map(clean)
    .filter((segment) => segment && segment !== '.' && segment !== '..');
  return segments.join('/') || 'file';
}

/** `report.pdf` again is `report (2).pdf`, whatever the case: some disks ignore it. */
export function createUniquePaths() {
  const taken = new Set<string>();
  return (path: string): string => {
    const [, stem = path, extension = ''] = /^(.*[^/])(\.[^./]*)$/.exec(path) ?? [];
    let candidate = path;
    for (let number = 2; taken.has(candidate.toLowerCase()); number += 1) {
      candidate = `${stem} (${number})${extension}`;
    }
    taken.add(candidate.toLowerCase());
    return candidate;
  };
}
