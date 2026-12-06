-- Organiser can choose at creation to see who got who (off for every existing draw, as promised to their players).
ALTER TABLE santa_draws ADD COLUMN organiser_sees INTEGER NOT NULL DEFAULT 0;
-- Set when someone's match changes after they'd opened it, so their page can tell them.
ALTER TABLE santa_participants ADD COLUMN match_changed INTEGER NOT NULL DEFAULT 0;
