ALTER TABLE `students` ADD COLUMN `foundation_done` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `part_checks` ADD COLUMN `current_q_id` integer DEFAULT 0 NOT NULL;
