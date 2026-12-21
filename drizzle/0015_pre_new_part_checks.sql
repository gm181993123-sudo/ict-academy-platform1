CREATE TABLE IF NOT EXISTS `pre_checks` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `student_id` integer NOT NULL,
  `unit_id` integer NOT NULL,
  `lesson_idx` integer DEFAULT 1 NOT NULL,
  `recall_passed` integer DEFAULT 0 NOT NULL,
  `cum_passed` integer DEFAULT 0 NOT NULL,
  `passed` integer DEFAULT 0 NOT NULL,
  `attempts` integer DEFAULT 0 NOT NULL,
  `stage` text DEFAULT 'ask' NOT NULL,
  `recall_q_id` integer DEFAULT 0 NOT NULL,
  `cum_q_id` integer DEFAULT 0 NOT NULL,
  `used_ids` text DEFAULT '[]' NOT NULL,
  `updated_at` integer DEFAULT 0 NOT NULL
);
