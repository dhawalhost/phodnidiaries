-- Phodni Diaries: remove the placeholder sponsor that the original seed put on Dal Tadka.
-- Sponsor labels must only ever name a real, paying brand (ASCI disclosure rules).
UPDATE recipes SET sponsored_by = NULL
WHERE slug = 'dal-tadka' AND sponsored_by = 'Desi Cow Ghee Co.';
