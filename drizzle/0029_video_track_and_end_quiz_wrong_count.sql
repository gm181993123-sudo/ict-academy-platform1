ALTER TABLE videos ADD COLUMN track TEXT NOT NULL DEFAULT 'arabic';
--> statement-breakpoint
ALTER TABLE end_quizzes ADD COLUMN wrong_count INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
UPDATE end_quizzes SET wrong_count = CASE WHEN passed = 1 THEN MAX(attempts - 1, 0) ELSE attempts END;
