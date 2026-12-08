import {
  type NativeClientManifest,
  NativeClientManifestSchema,
} from '@ismou-workspace/core-contracts';
import repositories from './modules/marketplace/built-in-repositories.json' with { type: 'json' };
import nativeClients from './modules/native-clients/built-in-native-clients.json' with {
  type: 'json',
};

/** What every core offers without an administrator: Ismou's own apps. */
export interface BuiltIns {
  /** The marketplace's repositories of Ismou's apps. */
  repositories: readonly string[];
  /** Ismou's apps installed on devices (the Android apps). */
  nativeClients: readonly NativeClientManifest[];
}

export const BUILT_INS: BuiltIns = {
  repositories,
  nativeClients: NativeClientManifestSchema.array().parse(nativeClients),
};
