CREATE TABLE speech_cache (
  cache_key TEXT PRIMARY KEY,
  blob_key TEXT NOT NULL,
  engine TEXT NOT NULL,
  lang TEXT NOT NULL,
  dialect TEXT NOT NULL DEFAULT 'eg',
  byte_size INTEGER NOT NULL DEFAULT 0,
  hits INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT 0,
  last_used_at INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE INDEX speech_cache_last_used_idx ON speech_cache (last_used_at);
