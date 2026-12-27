CREATE TABLE `artemis_account_preferences` (
	`account_id` text PRIMARY KEY NOT NULL,
	`memory` integer NOT NULL,
	`developer_mode` integer DEFAULT false NOT NULL,
	`updated_at` integer NOT NULL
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
	`model` text,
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
	`size` integer NOT NULL,
	`updated_at` integer NOT NULL,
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
CREATE TABLE `artemis_service_keys` (
	`id` text PRIMARY KEY NOT NULL,
	`service` text NOT NULL,
	`position` integer NOT NULL,
	`key` text NOT NULL,
	`url` text,
	`region` text,
	`updated_by` text NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `artemis_service_keys_service_position` ON `artemis_service_keys` (`service`,`position`);--> statement-breakpoint
CREATE TABLE `artemis_skill_lists` (
	`account_id` text PRIMARY KEY NOT NULL,
	`skills` text NOT NULL
);
--> statement-breakpoint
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
CREATE UNIQUE INDEX `artemis_web_pictures_url_unique` ON `artemis_web_pictures` (`url`);