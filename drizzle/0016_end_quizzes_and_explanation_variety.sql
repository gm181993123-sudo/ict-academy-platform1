CREATE TABLE IF NOT EXISTS `end_quizzes` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `student_id` integer NOT NULL,
  `unit_id` integer NOT NULL,
  `lesson_idx` integer DEFAULT 1 NOT NULL,
  `question_id` integer DEFAULT 0 NOT NULL,
  `passed` integer DEFAULT 0 NOT NULL,
  `attempts` integer DEFAULT 0 NOT NULL,
  `used_ids` text DEFAULT '[]' NOT NULL,
  `updated_at` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE `part_checks` ADD COLUMN `explain_count` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `part_checks` ADD COLUMN `used_approaches` text DEFAULT '[]' NOT NULL;
