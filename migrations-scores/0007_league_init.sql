-- Tab & Tally League. Teams or players, fixtures and results; the table is worked out from the results.

CREATE TABLE league_leagues (
  id TEXT PRIMARY KEY,
  reference TEXT NOT NULL UNIQUE,      -- LG-XXXX-XXXX
  name TEXT NOT NULL,
  win_points INTEGER NOT NULL DEFAULT 3,
  draw_points INTEGER NOT NULL DEFAULT 1,
  admin_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  extended INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE league_teams (
  id TEXT PRIMARY KEY,
  league_id TEXT NOT NULL REFERENCES league_leagues(id),
  name TEXT NOT NULL COLLATE NOCASE,
  position INTEGER NOT NULL,
  UNIQUE (league_id, name)
);

-- A match with no scores yet is a fixture.
CREATE TABLE league_matches (
  id TEXT PRIMARY KEY,
  league_id TEXT NOT NULL REFERENCES league_leagues(id),
  home_id TEXT NOT NULL REFERENCES league_teams(id),
  away_id TEXT NOT NULL REFERENCES league_teams(id),
  home_score INTEGER,
  away_score INTEGER,
  position INTEGER NOT NULL,           -- order fixtures were created in
  played_at TEXT
);

CREATE INDEX league_teams_league ON league_teams(league_id);
CREATE INDEX league_matches_league ON league_matches(league_id, position);
CREATE INDEX league_leagues_expires ON league_leagues(expires_at);
