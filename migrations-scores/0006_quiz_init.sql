-- Tab & Tally Quiz Night. Teams, rounds, and a score for each team in each round.

CREATE TABLE quiz_quizzes (
  id TEXT PRIMARY KEY,
  reference TEXT NOT NULL UNIQUE,      -- QZ-XXXX-XXXX
  name TEXT NOT NULL,
  admin_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  extended INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE quiz_teams (
  id TEXT PRIMARY KEY,
  quiz_id TEXT NOT NULL REFERENCES quiz_quizzes(id),
  name TEXT NOT NULL COLLATE NOCASE,
  position INTEGER NOT NULL,
  UNIQUE (quiz_id, name)
);

CREATE TABLE quiz_rounds (
  id TEXT PRIMARY KEY,
  quiz_id TEXT NOT NULL REFERENCES quiz_quizzes(id),
  name TEXT NOT NULL,
  position INTEGER NOT NULL
);

CREATE TABLE quiz_scores (
  round_id TEXT NOT NULL REFERENCES quiz_rounds(id),
  team_id TEXT NOT NULL REFERENCES quiz_teams(id),
  quiz_id TEXT NOT NULL REFERENCES quiz_quizzes(id),
  points REAL NOT NULL,                -- half points allowed
  PRIMARY KEY (round_id, team_id)
);

CREATE INDEX quiz_teams_quiz ON quiz_teams(quiz_id);
CREATE INDEX quiz_rounds_quiz ON quiz_rounds(quiz_id);
CREATE INDEX quiz_scores_quiz ON quiz_scores(quiz_id);
CREATE INDEX quiz_quizzes_expires ON quiz_quizzes(expires_at);
