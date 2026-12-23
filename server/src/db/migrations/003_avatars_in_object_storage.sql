-- Avatars moved from the database to object storage (S3): avatars/<user id>/<avatar_version>.
-- Images stored here before cannot be shown any more, so those users go back to their initials
-- (version 0) instead of pointing at a file that does not exist. They can upload their image again.
UPDATE users SET avatar_version = 0
WHERE avatar_version > 0 AND id IN (SELECT user_id FROM user_avatars);

DROP TABLE user_avatars;
