-- Tab & Tally Lists engine: one list, people respond to its items.
-- Powers Sign-up sheet (kind 'signup'), Find a date ('dates') and Gift list ('gifts').
-- It only records names and answers. No money is handled.

CREATE TABLE lists_lists (
  id TEXT PRIMARY KEY,
  reference TEXT NOT NULL UNIQUE,      -- SU-, FD- or GL-XXXX-XXXX
  kind TEXT NOT NULL,                  -- signup | dates | gifts
  title TEXT NOT NULL,
  about TEXT NOT NULL DEFAULT '',
  options TEXT NOT NULL DEFAULT '{}',  -- JSON: { paid?: true } for sign-ups, { surprise?: true } for gift lists
  chosen_item_id TEXT,                 -- Find a date: the date the organiser settled on
  admin_hash TEXT NOT NULL UNIQUE,     -- organiser link
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  extended INTEGER NOT NULL DEFAULT 0
);

-- Slots, date options or gifts.
CREATE TABLE lists_items (
  id TEXT PRIMARY KEY,
  list_id TEXT NOT NULL REFERENCES lists_lists(id),
  position INTEGER NOT NULL,
  label TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',     -- note, time, or a gift's link or price
  capacity INTEGER,                    -- sign-up places; NULL = no limit; gifts are always 1
  day TEXT                             -- Find a date: YYYY-MM-DD
);

-- Everyone who has answered. Each gets a private link to change their answers.
CREATE TABLE lists_people (
  id TEXT PRIMARY KEY,
  list_id TEXT NOT NULL REFERENCES lists_lists(id),
  name TEXT NOT NULL COLLATE NOCASE,
  edit_hash TEXT UNIQUE,               -- NULL when the organiser added them
  paid INTEGER NOT NULL DEFAULT 0,     -- sign-ups: organiser's tick, a record only
  created_at TEXT NOT NULL,
  UNIQUE (list_id, name)
);

-- value: sign-up 1 = in; dates 1 = maybe, 2 = yes; gifts 3 = claimed. No row = not in / no.
-- Joining order (rowid) decides who is in a full slot and who is a reserve, so answers kept on an edit keep their place.
CREATE TABLE lists_answers (
  list_id TEXT NOT NULL REFERENCES lists_lists(id),
  person_id TEXT NOT NULL REFERENCES lists_people(id),
  item_id TEXT NOT NULL REFERENCES lists_items(id),
  value INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (person_id, item_id)
);

CREATE INDEX lists_lists_expires ON lists_lists(expires_at);
CREATE INDEX lists_items_list ON lists_items(list_id, position);
CREATE INDEX lists_people_list ON lists_people(list_id);
CREATE INDEX lists_answers_list ON lists_answers(list_id);
CREATE UNIQUE INDEX lists_one_claim ON lists_answers(item_id) WHERE value = 3; -- gift claims: one person per gift
