-- Automatic fixtures and results for Prediction leagues, from the football-data.org API (attribution required).
-- feed_matches is a shared cache per competition; leagues with a `comp` copy matches from it.

ALTER TABLE pred_leagues ADD COLUMN comp TEXT;          -- e.g. PL, ELC, WC; NULL = fixtures added by hand
ALTER TABLE pred_matches ADD COLUMN ext_id TEXT;        -- football-data.org match id when it came from the feed
CREATE UNIQUE INDEX pred_matches_ext ON pred_matches(league_id, ext_id);

CREATE TABLE feed_matches (
  ext_id TEXT PRIMARY KEY,
  comp TEXT NOT NULL,
  home TEXT NOT NULL,
  away TEXT NOT NULL,
  kickoff TEXT NOT NULL,
  status TEXT NOT NULL,                                 -- SCHEDULED, TIMED, IN_PLAY, PAUSED, FINISHED, POSTPONED, CANCELLED ...
  home_goals INTEGER,
  away_goals INTEGER,
  updated_at TEXT NOT NULL
);
CREATE INDEX feed_matches_comp ON feed_matches(comp, kickoff);

-- When each competition was last fetched, so the free plan's 10 calls a minute are shared out fairly.
CREATE TABLE feed_runs (
  comp TEXT PRIMARY KEY,
  fetched_at TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX pred_leagues_comp ON pred_leagues(comp);
