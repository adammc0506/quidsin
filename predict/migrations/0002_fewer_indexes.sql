-- Every index costs a write per row on Cloudflare's free plan. The UNIQUE (league, date, home_id, away_id)
-- index already covers lookups by league and date, and the app reads whole leagues, so these go.
DROP INDEX IF EXISTS matches_league_date;
DROP INDEX IF EXISTS matches_home;
DROP INDEX IF EXISTS matches_away;
