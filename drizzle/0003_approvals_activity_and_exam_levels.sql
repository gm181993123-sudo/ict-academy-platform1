ALTER TABLE questions ADD COLUMN approved INTEGER NOT NULL DEFAULT 1;
--> statement-breakpoint
ALTER TABLE videos ADD COLUMN status TEXT NOT NULL DEFAULT 'approved';
--> statement-breakpoint
ALTER TABLE videos ADD COLUMN quiz_q TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE videos ADD COLUMN quiz_options TEXT NOT NULL DEFAULT '[]';
--> statement-breakpoint
ALTER TABLE videos ADD COLUMN quiz_correct INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE students ADD COLUMN last_active INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE attempts ADD COLUMN level TEXT NOT NULL DEFAULT 'يومي';
