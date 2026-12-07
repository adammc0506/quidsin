-- Tab & Tally Darts: X01 scorer. Visits are stored; scores, turns, legs and stats are worked out from them.

CREATE TABLE darts_games (
  id TEXT PRIMARY KEY,
  reference TEXT NOT NULL UNIQUE,      -- DT-XXXX-XXXX
  name TEXT NOT NULL,
  start INTEGER NOT NULL,              -- 301, 501 or 701
  double_out INTEGER NOT NULL,         -- 1 = finish on a double
  legs_to_win INTEGER NOT NULL,        -- first to this many legs
  match_no INTEGER NOT NULL DEFAULT 1, -- goes up on a rematch, so old visits stay out of the new match
  admin_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  extended INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE darts_players (
  id TEXT PRIMARY KEY,
  game_id TEXT NOT NULL REFERENCES darts_games(id),
  name TEXT NOT NULL,
  position INTEGER NOT NULL
);

CREATE TABLE darts_visits (
  id TEXT PRIMARY KEY,
  game_id TEXT NOT NULL REFERENCES darts_games(id),
  match_no INTEGER NOT NULL,
  player_id TEXT NOT NULL REFERENCES darts_players(id),
  score INTEGER NOT NULL,              -- what was thrown (kept on a bust, but counts as 0)
  darts INTEGER NOT NULL,              -- 3, or 1-3 on a checkout
  bust INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX darts_games_expires ON darts_games(expires_at);
CREATE INDEX darts_players_game ON darts_players(game_id);
CREATE INDEX darts_visits_game ON darts_visits(game_id, match_no);
