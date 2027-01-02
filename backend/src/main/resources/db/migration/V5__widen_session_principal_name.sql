-- Spring Session copies the reader's email into principal_name. Its stock schema allows 100 characters, but signup
-- accepts 254, so a longer email saved the account and then failed to start a session, at signup and every login.
-- TEXT, like app_user.email: the app sets the limit, and lowercasing can make an email slightly longer than it.
ALTER TABLE spring_session ALTER COLUMN principal_name TYPE TEXT;
