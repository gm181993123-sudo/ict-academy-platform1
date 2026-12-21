CREATE TABLE IF NOT EXISTS registration_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  grade INTEGER NOT NULL,
  track TEXT NOT NULL DEFAULT 'arabic',
  email TEXT NOT NULL DEFAULT '',
  parent_telegram TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  student_code TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
