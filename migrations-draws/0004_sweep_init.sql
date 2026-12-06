-- Tab & Tally Sweepstake. Items (teams, horses, numbers) are dealt to people at random once, when it's created.
-- It only records who has what. No money is handled.

CREATE TABLE sweep_sweeps (
  id TEXT PRIMARY KEY,
  reference TEXT NOT NULL UNIQUE,      -- SW-XXXX-XXXX
  name TEXT NOT NULL,
  about TEXT NOT NULL DEFAULT '',
  admin_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  extended INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE sweep_entrants (
  id TEXT PRIMARY KEY,
  sweep_id TEXT NOT NULL REFERENCES sweep_sweeps(id),
  name TEXT NOT NULL COLLATE NOCASE,
  position INTEGER NOT NULL,
  UNIQUE (sweep_id, name)
);

CREATE TABLE sweep_items (
  id TEXT PRIMARY KEY,
  sweep_id TEXT NOT NULL REFERENCES sweep_sweeps(id),
  label TEXT NOT NULL,
  position INTEGER NOT NULL,
  entrant_id TEXT REFERENCES sweep_entrants(id),  -- null if there were more items than people... or the reverse
  status TEXT NOT NULL DEFAULT 'in'         -- in | out | won
);

CREATE INDEX sweep_entrants_sweep ON sweep_entrants(sweep_id);
CREATE INDEX sweep_items_sweep ON sweep_items(sweep_id);
CREATE INDEX sweep_sweeps_expires ON sweep_sweeps(expires_at);
