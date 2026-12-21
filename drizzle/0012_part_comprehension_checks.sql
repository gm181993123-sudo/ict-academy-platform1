CREATE TABLE IF NOT EXISTS `part_checks` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `student_id` integer NOT NULL,
  `unit_id` integer NOT NULL,
  `lesson_idx` integer DEFAULT 1 NOT NULL,
  `attempts` integer DEFAULT 0 NOT NULL,
  `passed` integer DEFAULT 0 NOT NULL,
  `stage` text DEFAULT 'ask' NOT NULL,
  `used_ids` text DEFAULT '[]' NOT NULL,
  `updated_at` integer DEFAULT 0 NOT NULL
);
