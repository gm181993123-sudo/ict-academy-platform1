ALTER TABLE `students` ADD COLUMN `email` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `questions` ADD COLUMN `code` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `questions` ADD COLUMN `lesson_idx` integer DEFAULT 1 NOT NULL;
--> statement-breakpoint
ALTER TABLE `questions` ADD COLUMN `difficulty` integer DEFAULT 2 NOT NULL;
--> statement-breakpoint
ALTER TABLE `questions` ADD COLUMN `seen_count` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `questions` ADD COLUMN `wrong_count` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `questions` ADD COLUMN `suspicious` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `gate_checks` ADD COLUMN `assisted` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `essays` ADD COLUMN `rubric` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `essays` ADD COLUMN `appeal_status` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE `otp_codes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`channel` text NOT NULL,
	`target` text NOT NULL,
	`code` text NOT NULL,
	`expires_at` integer NOT NULL,
	`used` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `diagnostics` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`student_id` integer NOT NULL,
	`unit_id` integer NOT NULL,
	`skill` text NOT NULL,
	`asked` integer DEFAULT 0 NOT NULL,
	`correct_streak` integer DEFAULT 0 NOT NULL,
	`wrong_streak` integer DEFAULT 0 NOT NULL,
	`verdict` text DEFAULT 'undecided' NOT NULL,
	`used_ids` text DEFAULT '[]' NOT NULL,
	`started_at` integer DEFAULT 0 NOT NULL,
	`updated_at` integer NOT NULL
);
