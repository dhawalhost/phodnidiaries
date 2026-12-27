-- Phodni Diaries: give each sponsor a category so the "blocked ad categories"
-- setting (gambling, alcohol, miracle weight-loss, ...) can actually be enforced.
ALTER TABLE sponsors ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT '';
