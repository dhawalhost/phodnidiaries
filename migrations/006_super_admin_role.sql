-- Phodni Diaries: Dedicated internal super_admin role separate from community moderators
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_contributor_level_check;
ALTER TABLE users ADD CONSTRAINT users_contributor_level_check
    CHECK (contributor_level IN ('new', 'contributor', 'trusted', 'moderator', 'super_admin'));
