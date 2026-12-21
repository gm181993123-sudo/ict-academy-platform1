ALTER TABLE student_projects ADD COLUMN project_kind TEXT NOT NULL DEFAULT 'code';
--> statement-breakpoint
ALTER TABLE student_projects ADD COLUMN activity TEXT NOT NULL DEFAULT '';
