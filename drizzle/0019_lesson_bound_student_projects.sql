ALTER TABLE `student_projects` ADD COLUMN `lesson_idx` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `student_projects` ADD COLUMN `lesson_title` text DEFAULT '' NOT NULL;
