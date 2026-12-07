-- The organiser can call the end of a prediction league. Ended leagues stop taking picks, joins and new fixtures;
-- the final table stays viewable until the league expires. NULL = still running. Reversible by the organiser.
ALTER TABLE pred_leagues ADD COLUMN ended_at TEXT;
