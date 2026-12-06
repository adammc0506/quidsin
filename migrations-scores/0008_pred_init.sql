-- Tab & Tally Prediction league. The organiser adds fixtures and results; players predict scores before kick-off.
-- No money and no betting: points only.

CREATE TABLE pred_leagues (
  id TEXT PRIMARY KEY,
  reference TEXT NOT NULL UNIQUE,      -- PL-XXXX-XXXX
  name TEXT NOT NULL,
  about TEXT NOT NULL DEFAULT '',
  exact_points INTEGER NOT NULL,       -- right score
  result_points INTEGER NOT NULL,      -- right winner or draw
  admin_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  extended INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE pred_matches (
  id TEXT PRIMARY KEY,
  league_id TEXT NOT NULL REFERENCES pred_leagues(id),
  home TEXT NOT NULL,
  away TEXT NOT NULL,
  kickoff TEXT NOT NULL,               -- ISO time; predictions lock then
  home_goals INTEGER,                  -- NULL until the organiser enters the result
  away_goals INTEGER
);

CREATE TABLE pred_players (
  id TEXT PRIMARY KEY,
  league_id TEXT NOT NULL REFERENCES pred_leagues(id),
  name TEXT NOT NULL COLLATE NOCASE,
  edit_hash TEXT NOT NULL UNIQUE,      -- each player's private link
  created_at TEXT NOT NULL,
  UNIQUE (league_id, name)
);

CREATE TABLE pred_picks (
  league_id TEXT NOT NULL REFERENCES pred_leagues(id),
  player_id TEXT NOT NULL REFERENCES pred_players(id),
  match_id TEXT NOT NULL REFERENCES pred_matches(id),
  home INTEGER NOT NULL,
  away INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (player_id, match_id)
);

CREATE INDEX pred_leagues_expires ON pred_leagues(expires_at);
CREATE INDEX pred_matches_league ON pred_matches(league_id, kickoff);
CREATE INDEX pred_players_league ON pred_players(league_id);
CREATE INDEX pred_picks_league ON pred_picks(league_id);
