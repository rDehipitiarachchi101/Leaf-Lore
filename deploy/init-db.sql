-- Runs once, as the postgres superuser, when the database is first created.
-- The app logs in as a normal role. It owns its database, so Flyway can migrate it,
-- but it can't run shell commands in the container the way a superuser can.
\getenv app_password DB_PASSWORD
CREATE ROLE leaflore LOGIN PASSWORD :'app_password';
ALTER DATABASE leaflore OWNER TO leaflore;
