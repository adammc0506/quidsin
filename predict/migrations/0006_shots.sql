-- Shots and shots on target, from football-data.co.uk results files. A steadier sign of team strength than goals.
ALTER TABLE matches ADD COLUMN hs INTEGER;
ALTER TABLE matches ADD COLUMN as_ INTEGER;
ALTER TABLE matches ADD COLUMN hst INTEGER;
ALTER TABLE matches ADD COLUMN ast INTEGER;
