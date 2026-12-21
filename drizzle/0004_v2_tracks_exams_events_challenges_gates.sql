ALTER TABLE units ADD COLUMN term INTEGER NOT NULL DEFAULT 1;
--> statement-breakpoint
ALTER TABLE units ADD COLUMN book_page INTEGER;
--> statement-breakpoint
ALTER TABLE units ADD COLUMN title_en TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE students ADD COLUMN track TEXT NOT NULL DEFAULT 'arabic';
--> statement-breakpoint
ALTER TABLE students ADD COLUMN parent_telegram TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE students ADD COLUMN parent_consent INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE questions ADD COLUMN qtype TEXT NOT NULL DEFAULT 'mcq';
--> statement-breakpoint
ALTER TABLE questions ADD COLUMN level_tag TEXT NOT NULL DEFAULT 'تذكر وفهم';
--> statement-breakpoint
ALTER TABLE questions ADD COLUMN video_ts INTEGER;
--> statement-breakpoint
ALTER TABLE videos ADD COLUMN timestamp_sec INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE attempts ADD COLUMN exam_key TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
CREATE TABLE exam_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL,
  grade INTEGER NOT NULL,
  level TEXT NOT NULL,
  exam_key TEXT NOT NULL,
  unit_id INTEGER,
  question_ids TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'started',
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uuid TEXT NOT NULL,
  student_code TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL,
  payload TEXT NOT NULL DEFAULT '',
  synced INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE challenges (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  grade INTEGER NOT NULL,
  term INTEGER NOT NULL DEFAULT 1,
  title TEXT NOT NULL,
  title_en TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'game',
  game_key TEXT NOT NULL DEFAULT '',
  icon TEXT NOT NULL DEFAULT '🏆',
  description TEXT NOT NULL DEFAULT '',
  xp_reward INTEGER NOT NULL DEFAULT 50,
  sort INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE gate_checks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL,
  unit_id INTEGER NOT NULL,
  passed INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
