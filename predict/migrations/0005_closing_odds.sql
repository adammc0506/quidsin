-- Closing odds (market average just before kick-off), from football-data.co.uk results files (2019/20 onwards).
-- Beating the closing price is the quickest honest sign of a real edge, long before results settle the question.
ALTER TABLE matches ADD COLUMN close_h REAL;
ALTER TABLE matches ADD COLUMN close_d REAL;
ALTER TABLE matches ADD COLUMN close_a REAL;
ALTER TABLE matches ADD COLUMN close_over25 REAL;
ALTER TABLE matches ADD COLUMN close_under25 REAL;
