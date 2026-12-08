-- List names (Figures 3.11–3.15). Optional: a list without one is titled "Draft", or by the date and
-- time it was published.
ALTER TABLE lists ADD COLUMN name VARCHAR(100) NOT NULL DEFAULT '';
