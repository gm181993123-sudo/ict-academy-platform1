ALTER TABLE students ADD COLUMN student_phone TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE registration_requests ADD COLUMN student_phone TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS parent_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_code TEXT NOT NULL DEFAULT '',
  student_name TEXT NOT NULL DEFAULT '',
  text TEXT NOT NULL DEFAULT '',
  reply_text TEXT NOT NULL DEFAULT '',
  replied INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT 0
);
