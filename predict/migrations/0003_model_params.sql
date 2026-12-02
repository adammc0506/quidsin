-- Results of each tuning run: the chosen settings and how they scored on seasons held back from tuning.
CREATE TABLE model_params (
  id INTEGER PRIMARY KEY,
  at TEXT NOT NULL,
  report TEXT NOT NULL -- JSON
);
