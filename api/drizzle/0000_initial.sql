CREATE TABLE `account_deletion_notices` (
	`id` text PRIMARY KEY NOT NULL,
	`app_id` text NOT NULL,
	`account_id` text NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`next_attempt_at` integer NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `account_deletion_notices_next_attempt_index` ON `account_deletion_notices` (`next_attempt_at`);--> statement-breakpoint
CREATE TABLE `account_invitations` (
	`id` text PRIMARY KEY NOT NULL,
	`token_hash` text NOT NULL,
	`email` text,
	`name` text,
	`created_by` text,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`used_at` integer,
	`used_by` text,
	FOREIGN KEY (`created_by`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`used_by`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `account_invitations_tokenHash_unique` ON `account_invitations` (`token_hash`);--> statement-breakpoint
CREATE INDEX `account_invitations_expires_at_idx` ON `account_invitations` (`expires_at`);--> statement-breakpoint
CREATE TABLE `account_permissions` (
	`account_id` text NOT NULL,
	`permission` text NOT NULL,
	PRIMARY KEY(`account_id`, `permission`),
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`name` text NOT NULL,
	`password_hash` text NOT NULL,
	`avatar` text NOT NULL,
	`locale` text DEFAULT 'en' NOT NULL,
	`compact_rows` integer DEFAULT false NOT NULL,
	`reduced_motion` integer DEFAULT false NOT NULL,
	`notification_level` text DEFAULT 'important' NOT NULL,
	`password_changed_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `accounts_email_unique` ON `accounts` (`email`);--> statement-breakpoint
CREATE TABLE `activity_events` (
	`id` text PRIMARY KEY NOT NULL,
	`occurred_at` integer NOT NULL,
	`level` text NOT NULL,
	`action` text NOT NULL,
	`account_id` text,
	`app_id` text,
	`via_app_id` text,
	`details` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `activity_events_occurred_at_idx` ON `activity_events` (`occurred_at`,`id`);--> statement-breakpoint
CREATE INDEX `activity_events_account_idx` ON `activity_events` (`account_id`,`occurred_at`,`id`);--> statement-breakpoint
CREATE INDEX `activity_events_app_idx` ON `activity_events` (`app_id`,`occurred_at`,`id`);--> statement-breakpoint
CREATE INDEX `activity_events_via_app_idx` ON `activity_events` (`via_app_id`,`occurred_at`,`id`);--> statement-breakpoint
CREATE INDEX `activity_events_action_idx` ON `activity_events` (`action`,`occurred_at`,`id`);--> statement-breakpoint
CREATE TABLE `app_consents` (
	`account_id` text NOT NULL,
	`app_id` text NOT NULL,
	`permissions` text NOT NULL,
	`consented_at` integer NOT NULL,
	PRIMARY KEY(`account_id`, `app_id`),
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `app_icons` (
	`app_id` text PRIMARY KEY NOT NULL,
	`content` blob NOT NULL,
	`content_type` text NOT NULL,
	`version` text NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`app_id`) REFERENCES `apps`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `app_repositories` (
	`id` text PRIMARY KEY NOT NULL,
	`url` text NOT NULL,
	`added_by` text,
	`added_at` integer NOT NULL,
	FOREIGN KEY (`added_by`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `app_repositories_url_unique` ON `app_repositories` (`url`);--> statement-breakpoint
CREATE TABLE `apps` (
	`id` text PRIMARY KEY NOT NULL,
	`url` text NOT NULL,
	`manifest` text NOT NULL,
	`pending_manifest` text,
	`pending_manifest_received_at` integer,
	`enrolled_by` text,
	`enrolled_at` integer NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`removed_at` integer,
	`removal_restores` text,
	FOREIGN KEY (`enrolled_by`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `apps_url_unique` ON `apps` (`url`);--> statement-breakpoint
CREATE TABLE `browser_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`token_hash` text NOT NULL,
	`account_id` text NOT NULL,
	`user_agent` text NOT NULL,
	`oidc_session_uid` text,
	`created_at` integer NOT NULL,
	`last_seen_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`revoked_at` integer,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `browser_sessions_tokenHash_unique` ON `browser_sessions` (`token_hash`);--> statement-breakpoint
CREATE INDEX `browser_sessions_account_idx` ON `browser_sessions` (`account_id`);--> statement-breakpoint
CREATE TABLE `entity_shares` (
	`type` text NOT NULL,
	`provider_id` text NOT NULL,
	`owner_id` text NOT NULL,
	`entity_id` text NOT NULL,
	`account_id` text NOT NULL,
	`permissions` text NOT NULL,
	`granted_by` text,
	`granted_at` integer NOT NULL,
	PRIMARY KEY(`type`, `provider_id`, `owner_id`, `entity_id`, `account_id`),
	FOREIGN KEY (`owner_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`granted_by`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `entity_shares_account_type_idx` ON `entity_shares` (`account_id`,`type`);--> statement-breakpoint
CREATE TABLE `installations` (
	`app_id` text PRIMARY KEY NOT NULL,
	`repository_id` text,
	`package` text NOT NULL,
	`installed_by` text,
	`installed_at` integer NOT NULL,
	`removed_at` integer,
	`port` integer,
	FOREIGN KEY (`repository_id`) REFERENCES `app_repositories`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`installed_by`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `installations_port_unique` ON `installations` (`port`);--> statement-breakpoint
CREATE TABLE `instance_settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_by` text,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`updated_by`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `native_clients` (
	`id` text PRIMARY KEY NOT NULL,
	`manifest` text NOT NULL,
	`enrolled_by` text,
	`enrolled_at` integer NOT NULL,
	`removed_at` integer,
	FOREIGN KEY (`enrolled_by`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `native_devices` (
	`grant_id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`client_id` text NOT NULL,
	`name` text NOT NULL,
	`created_at` integer NOT NULL,
	`last_seen_at` integer NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `native_devices_account_idx` ON `native_devices` (`account_id`);--> statement-breakpoint
CREATE TABLE `native_session_codes` (
	`code_hash` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`app_id` text NOT NULL,
	`client_id` text NOT NULL,
	`native_grant_id` text NOT NULL,
	`expires_at` integer NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `native_sessions` (
	`grant_id` text PRIMARY KEY NOT NULL,
	`app_id` text NOT NULL,
	`account_id` text NOT NULL,
	`sid` text NOT NULL,
	`client_id` text NOT NULL,
	`native_grant_id` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `native_sessions_native_grant_id_index` ON `native_sessions` (`native_grant_id`);--> statement-breakpoint
CREATE INDEX `native_sessions_account_id_index` ON `native_sessions` (`account_id`);--> statement-breakpoint
CREATE INDEX `native_sessions_client_id_index` ON `native_sessions` (`client_id`);--> statement-breakpoint
CREATE INDEX `native_sessions_app_id_index` ON `native_sessions` (`app_id`);--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`app_id` text NOT NULL,
	`level` text NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`path` text,
	`tag` text,
	`created_at` integer NOT NULL,
	`read_at` integer,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `notifications_account_idx` ON `notifications` (`account_id`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `notifications_tag_idx` ON `notifications` (`account_id`,`app_id`,`tag`) WHERE "notifications"."tag" is not null;--> statement-breakpoint
CREATE TABLE `oidc_records` (
	`model` text NOT NULL,
	`id` text NOT NULL,
	`payload` text NOT NULL,
	`grant_id` text,
	`uid` text,
	`user_code` text,
	`account_id` text,
	`client_id` text,
	`expires_at` integer,
	PRIMARY KEY(`model`, `id`)
);
--> statement-breakpoint
CREATE INDEX `oidc_records_grant_id_index` ON `oidc_records` (`grant_id`);--> statement-breakpoint
CREATE INDEX `oidc_records_uid_index` ON `oidc_records` (`uid`);--> statement-breakpoint
CREATE INDEX `oidc_records_account_id_index` ON `oidc_records` (`account_id`);--> statement-breakpoint
CREATE INDEX `oidc_records_client_id_index` ON `oidc_records` (`client_id`);--> statement-breakpoint
CREATE TABLE `oidc_secrets` (
	`name` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `password_resets` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`created_by` text,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `password_resets_accountId_unique` ON `password_resets` (`account_id`);--> statement-breakpoint
CREATE TABLE `push_subscriptions` (
	`id` text PRIMARY KEY NOT NULL,
	`browser_session_id` text NOT NULL,
	`account_id` text NOT NULL,
	`endpoint` text NOT NULL,
	`p256dh` text NOT NULL,
	`auth` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`browser_session_id`) REFERENCES `browser_sessions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `push_subscriptions_browserSessionId_unique` ON `push_subscriptions` (`browser_session_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `push_subscriptions_endpoint_unique` ON `push_subscriptions` (`endpoint`);--> statement-breakpoint
CREATE INDEX `push_subscriptions_account_idx` ON `push_subscriptions` (`account_id`);--> statement-breakpoint
CREATE TABLE `stored_files` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`visibility` text NOT NULL,
	`content_type` text NOT NULL,
	`size` integer NOT NULL,
	`content` blob NOT NULL,
	`hash` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `stored_files_owner_index` ON `stored_files` (`owner`);--> statement-breakpoint
CREATE TABLE `artemis_account_preferences` (
	`account_id` text PRIMARY KEY NOT NULL,
	`response_length` text DEFAULT 'normal' NOT NULL,
	`show_progress` integer DEFAULT true NOT NULL,
	`show_steps` integer DEFAULT false NOT NULL,
	`developer_mode` integer DEFAULT false NOT NULL,
	`effects` text,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `artemis_allowed_tools` (
	`account_id` text NOT NULL,
	`tool` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`account_id`, `tool`)
);
--> statement-breakpoint
CREATE TABLE `artemis_conversation_chunks` (
	`id` text PRIMARY KEY NOT NULL,
	`conversation_id` text NOT NULL,
	`short_id` text NOT NULL,
	`parent_id` text,
	`end_message_id` text NOT NULL,
	`first_turn` integer NOT NULL,
	`last_turn` integer NOT NULL,
	`small` text NOT NULL,
	`detailed` text NOT NULL,
	`keywords` text NOT NULL,
	`ledger` text NOT NULL,
	`model` text NOT NULL,
	`input_tokens` integer NOT NULL,
	`output_tokens` integer NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `artemis_conversation_chunks_conversation_index` ON `artemis_conversation_chunks` (`conversation_id`);--> statement-breakpoint
CREATE INDEX `artemis_conversation_chunks_end_index` ON `artemis_conversation_chunks` (`end_message_id`);--> statement-breakpoint
CREATE TABLE `artemis_conversation_files` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`conversation_id` text,
	`stored_file_id` text NOT NULL,
	`name` text NOT NULL,
	`content_type` text NOT NULL,
	`size` integer NOT NULL,
	`origin` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `artemis_conversation_files_account_index` ON `artemis_conversation_files` (`account_id`);--> statement-breakpoint
CREATE INDEX `artemis_conversation_files_conversation_index` ON `artemis_conversation_files` (`conversation_id`);--> statement-breakpoint
CREATE TABLE `artemis_conversations` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`title` text,
	`is_main` integer DEFAULT false NOT NULL,
	`model` text NOT NULL,
	`secret` text,
	`active_leaf_id` text,
	`unread` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `artemis_conversations_account_updated_index` ON `artemis_conversations` (`account_id`,`updated_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `artemis_conversations_main_per_account` ON `artemis_conversations` (`account_id`) WHERE is_main = 1;--> statement-breakpoint
CREATE TABLE `artemis_memory_files` (
	`account_id` text NOT NULL,
	`name` text NOT NULL,
	`stored_file_id` text,
	`revision` integer NOT NULL,
	`outside` integer NOT NULL,
	`size` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`removed_at` integer,
	PRIMARY KEY(`account_id`, `name`)
);
--> statement-breakpoint
CREATE TABLE `artemis_message_search_entries` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`message_id` text NOT NULL,
	`conversation_id` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `artemis_message_search_entries_message_index` ON `artemis_message_search_entries` (`message_id`);--> statement-breakpoint
CREATE INDEX `artemis_message_search_entries_conversation_index` ON `artemis_message_search_entries` (`conversation_id`);--> statement-breakpoint
CREATE TABLE `artemis_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`conversation_id` text NOT NULL,
	`parent_id` text,
	`author` text NOT NULL,
	`model` text,
	`status` text,
	`error` text,
	`content` text NOT NULL,
	`created_at` integer NOT NULL,
	`visited_at` integer
);
--> statement-breakpoint
CREATE INDEX `artemis_messages_conversation_index` ON `artemis_messages` (`conversation_id`);--> statement-breakpoint
CREATE INDEX `artemis_messages_status_index` ON `artemis_messages` (`status`);--> statement-breakpoint
CREATE TABLE `artemis_model_selections` (
	`role` text PRIMARY KEY NOT NULL,
	`ref` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `artemis_seen_addresses` (
	`account_id` text NOT NULL,
	`address` text NOT NULL,
	`host` text NOT NULL,
	`seen_at` integer NOT NULL,
	PRIMARY KEY(`account_id`, `address`)
);
--> statement-breakpoint
CREATE TABLE `artemis_service_keys` (
	`id` text PRIMARY KEY NOT NULL,
	`service` text NOT NULL,
	`position` integer NOT NULL,
	`key` text NOT NULL,
	`url` text,
	`region` text,
	`updated_by` text NOT NULL,
	`updated_at` integer NOT NULL,
	`removed_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `artemis_service_keys_service_position` ON `artemis_service_keys` (`service`,`position`);--> statement-breakpoint
CREATE TABLE `artemis_skill_lists` (
	`account_id` text PRIMARY KEY NOT NULL,
	`skills` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `artemis_spending` (
	`id` integer PRIMARY KEY NOT NULL,
	`monthly_limit_cents` integer
);
--> statement-breakpoint
CREATE TABLE `artemis_thing_refs` (
	`account_id` text NOT NULL,
	`ref` text NOT NULL,
	`type` text NOT NULL,
	`provider_id` text NOT NULL,
	`owner_id` text NOT NULL,
	`entity_id` text NOT NULL,
	`via` text,
	`seen_at` integer NOT NULL,
	PRIMARY KEY(`account_id`, `ref`)
);
--> statement-breakpoint
CREATE TABLE `artemis_usage` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`service` text NOT NULL,
	`model` text,
	`purpose` text NOT NULL,
	`input_tokens` integer DEFAULT 0 NOT NULL,
	`cached_input_tokens` integer DEFAULT 0 NOT NULL,
	`output_tokens` integer DEFAULT 0 NOT NULL,
	`units` integer DEFAULT 0 NOT NULL,
	`cost_micros` integer
);
--> statement-breakpoint
CREATE INDEX `artemis_usage_created_index` ON `artemis_usage` (`created_at`);--> statement-breakpoint
CREATE INDEX `artemis_usage_account_index` ON `artemis_usage` (`account_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `artemis_web_lookups` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `artemis_web_pictures` (
	`id` text PRIMARY KEY NOT NULL,
	`url` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `artemis_web_pictures_url_unique` ON `artemis_web_pictures` (`url`);--> statement-breakpoint
-- The full-text index of Artemis's messages (what people and Artemis wrote), which Drizzle doesn't
-- describe: each row's id is its `artemis_message_search_entries.id`. Lower case and without accents.
CREATE VIRTUAL TABLE `artemis_message_search` USING fts5(`text`, tokenize = 'unicode61 remove_diacritics 2');
