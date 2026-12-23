-- Demo accounts: the sample users, whose passwords are published in the README. With DEMO_READ_ONLY on
-- (the public site), anyone can log in to them and look around, but nobody can change or delete them.
ALTER TABLE users ADD COLUMN is_demo BOOLEAN NOT NULL DEFAULT false;

-- Sample data generated before this column existed. The seed's users are Joe, Jane and
-- first.last.N@example.com; example.com is reserved for examples, so no real person has such an address.
UPDATE users SET is_demo = true
WHERE email IN ('joe@shmo.com', 'jane@doe.com') OR email LIKE '%@example.com';
