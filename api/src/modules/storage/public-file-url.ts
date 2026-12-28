import { CORE_STORAGE_PATHS, fillPath } from '@ismou-workspace/contracts';

/** Where anyone can display a public file of the core storage. */
export function publicFileUrl(coreUrl: string, fileId: string): string {
  return `${coreUrl}${fillPath(CORE_STORAGE_PATHS.publicFile, { fileId })}`;
}
