import type { Preferences } from '@ismou-workspace/artemis-contracts';
import type { ToolEffect } from '@ismou-workspace/contracts';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** Effects somebody else receives. */
export type OutwardEffect = Extract<ToolEffect, 'send' | 'invite' | 'share'>;

/** Whether Artemis asks before an effect, or does it. */
export type EffectSetting = 'ask' | 'allow';

/** For what somebody else receives, she may also be left to decide from what the person asked. */
export type OutwardSetting = EffectSetting | 'decide';

/** The effects an account sets; `destroy` is asked, always. */
export type EffectSettings = Record<OutwardEffect, OutwardSetting> &
  Record<Exclude<ToolEffect, OutwardEffect | 'destroy'>, EffectSetting>;

/** How each account likes Artemis, once it changed the defaults. */
export const accountPreferences = sqliteTable('artemis_account_preferences', {
  /** Account id (OIDC `sub`). */
  accountId: text().primaryKey(),
  responseLength: text().$type<Preferences['responseLength']>().notNull().default('normal'),
  /** Artemis says what she is doing as she does it. */
  showProgress: integer({ mode: 'boolean' }).notNull().default(true),
  showSteps: integer({ mode: 'boolean' }).notNull().default(false),
  /** Developer mode: an administrator sees the compacted spans of its conversations. */
  developerMode: integer({ mode: 'boolean' }).notNull().default(false),
  /** What the account asks to be asked about; `null`: the defaults. */
  effects: text({ mode: 'json' }).$type<EffectSettings>(),
  updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
});
