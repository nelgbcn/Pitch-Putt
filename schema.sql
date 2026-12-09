-- Reserved for Cloudflare D1. No public API until authentication is configured.
CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS rounds (id TEXT PRIMARY KEY, player_id TEXT NOT NULL REFERENCES players(id), course_id TEXT NOT NULL, started_at TEXT NOT NULL, finished_at TEXT, scores_json TEXT NOT NULL, putts_json TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS rounds_player_date ON rounds(player_id,started_at);
