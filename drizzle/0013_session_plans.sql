CREATE TABLE IF NOT EXISTS `session_plans` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `student_id` integer NOT NULL,
  `day_key` text NOT NULL,
  `unit_id` integer NOT NULL,
  `created_at` integer DEFAULT 0 NOT NULL
);
