import { type Database, openDatabase } from '@ismou-workspace/server-kit';
import type { CoreConfig } from '../core.config';
import * as coreSchema from './schema';

export type CoreDatabase = Database<typeof coreSchema>;

export function openCoreDatabase({
  databasePath,
  migrationsFolder,
}: Pick<CoreConfig, 'databasePath' | 'migrationsFolder'>) {
  return openDatabase({ path: databasePath, schema: coreSchema, migrationsFolder });
}
