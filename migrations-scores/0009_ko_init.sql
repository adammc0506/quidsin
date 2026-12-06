-- Tab & Tally Knockout: a single-elimination bracket. Byes go to the top seeds; winners move on by themselves.

CREATE TABLE ko_cups (
  id TEXT PRIMARY KEY,
  reference TEXT NOT NULL UNIQUE,      -- KO-XXXX-XXXX
  name TEXT NOT NULL,
  about TEXT NOT NULL DEFAULT '',
  size INTEGER NOT NULL,               -- bracket size: 2, 4, 8 ... 128
  admin_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  extended INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE ko_entrants (
  id TEXT PRIMARY KEY,
  cup_id TEXT NOT NULL REFERENCES ko_cups(id),
  name TEXT NOT NULL COLLATE NOCASE,
  seed INTEGER NOT NULL,               -- 1 = top seed (gets a bye first)
  UNIQUE (cup_id, name)
);

-- round 1 is the first round; slot counts from 0 within a round.
CREATE TABLE ko_matches (
  id TEXT PRIMARY KEY,
  cup_id TEXT NOT NULL REFERENCES ko_cups(id),
  round INTEGER NOT NULL,
  slot INTEGER NOT NULL,
  a_id TEXT,
  b_id TEXT,
  a_score INTEGER,
  b_score INTEGER,
  winner_id TEXT,
  UNIQUE (cup_id, round, slot)
);

CREATE INDEX ko_cups_expires ON ko_cups(expires_at);
CREATE INDEX ko_entrants_cup ON ko_entrants(cup_id);
