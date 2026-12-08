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
CREATE INDEX `native_sessions_app_id_index` ON `native_sessions` (`app_id`);