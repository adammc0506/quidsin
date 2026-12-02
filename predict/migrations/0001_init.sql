-- Football Predict (personal). Data from football-data.co.uk, loaded by a manually run GitHub job.
CREATE TABLE leagues (
  code TEXT PRIMARY KEY,          -- E0, SC0, D1 ...
  country TEXT NOT NULL,
  name TEXT NOT NULL
);
CREATE TABLE teams (
  id INTEGER PRIMARY KEY,
  country TEXT NOT NULL,
  name TEXT NOT NULL,             -- canonical name, as used in the results files
  UNIQUE (country, name)
);
-- Every spelling we accept for a team, including its own canonical name.
CREATE TABLE team_aliases (
  country TEXT NOT NULL,
  alias TEXT NOT NULL,
  team_id INTEGER NOT NULL REFERENCES teams(id),
  PRIMARY KEY (country, alias)
);
-- Names seen in fixtures that match no team. Shown on the status page so they can be mapped.
CREATE TABLE unmapped_names (
  country TEXT NOT NULL,
  name TEXT NOT NULL,
  league TEXT NOT NULL,
  first_seen TEXT NOT NULL,
  PRIMARY KEY (country, name)
);
-- Results and fixtures. A fixture has NULL goals.
CREATE TABLE matches (
  id INTEGER PRIMARY KEY,
  league TEXT NOT NULL REFERENCES leagues(code),
  season TEXT NOT NULL,           -- 2026/27
  date TEXT NOT NULL,             -- YYYY-MM-DD
  time TEXT,
  home_id INTEGER NOT NULL REFERENCES teams(id),
  away_id INTEGER NOT NULL REFERENCES teams(id),
  fthg INTEGER, ftag INTEGER, hthg INTEGER, htag INTEGER,
  hc INTEGER, ac INTEGER, hy INTEGER, ay INTEGER, hr INTEGER, ar INTEGER, hf INTEGER, af INTEGER,
  odd_h REAL, odd_d REAL, odd_a REAL, odd_over25 REAL, odd_under25 REAL,
  UNIQUE (league, date, home_id, away_id)
);
CREATE INDEX matches_league_date ON matches (league, date);
CREATE INDEX matches_home ON matches (home_id, date);
CREATE INDEX matches_away ON matches (away_id, date);
CREATE TABLE loads (
  id INTEGER PRIMARY KEY,
  at TEXT NOT NULL,
  note TEXT NOT NULL
);
