CREATE TABLE IF NOT EXISTS `homework_tasks` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `student_id` integer NOT NULL,
  `unit_id` integer NOT NULL,
  `lesson_idx` integer DEFAULT 1 NOT NULL,
  `question_ids` text DEFAULT '[]' NOT NULL,
  `due_at` integer DEFAULT 0 NOT NULL,
  `status` text DEFAULT 'assigned' NOT NULL,
  `answers` text DEFAULT '[]' NOT NULL,
  `results` text DEFAULT '[]' NOT NULL,
  `score` integer DEFAULT 0 NOT NULL,
  `total` integer DEFAULT 0 NOT NULL,
  `created_at` integer DEFAULT 0 NOT NULL,
  `graded_at` integer DEFAULT 0 NOT NULL
);
