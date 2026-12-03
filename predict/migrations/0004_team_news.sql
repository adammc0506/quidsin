-- Team news from API-Football: who's out for upcoming matches, and each league's top scorers and assisters.
CREATE TABLE api_teams (
  api_id INTEGER PRIMARY KEY,
  league TEXT NOT NULL,
  api_name TEXT NOT NULL,
  team_id INTEGER REFERENCES teams(id) -- NULL until matched; unmatched names are shown on the status page
);
CREATE TABLE injuries (
  date TEXT NOT NULL,             -- match date
  league TEXT NOT NULL,
  api_team INTEGER NOT NULL,
  api_player INTEGER NOT NULL,
  player TEXT NOT NULL,
  type TEXT NOT NULL,             -- "Missing Fixture" or "Questionable"
  reason TEXT,
  PRIMARY KEY (date, api_team, api_player)
);
CREATE TABLE key_players (
  league TEXT NOT NULL,
  api_player INTEGER NOT NULL,
  api_team INTEGER NOT NULL,
  player TEXT NOT NULL,
  goals INTEGER NOT NULL,
  assists INTEGER NOT NULL,
  PRIMARY KEY (league, api_player)
);
