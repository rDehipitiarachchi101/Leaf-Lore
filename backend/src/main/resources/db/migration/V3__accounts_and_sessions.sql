-- Real accounts: email + password hash on app_user, and server-side login sessions.

ALTER TABLE app_user
    ADD COLUMN email         TEXT,
    ADD COLUMN password_hash TEXT; -- NULL means the account can't sign in with a password

-- The demo reader is entered through the "Try the demo" endpoint, never with a password.
UPDATE app_user SET email = 'demo@example.com' WHERE id = 1;

ALTER TABLE app_user ALTER COLUMN email SET NOT NULL;

-- Emails are stored lowercased by the app; the index also guards against case-only duplicates.
CREATE UNIQUE INDEX app_user_email_lower_idx ON app_user (lower(email));

-- Spring Session JDBC tables (from spring-session-jdbc's schema-postgresql.sql).
-- One row per logged-in browser session; deleting a row logs that browser out.
CREATE TABLE spring_session (
    primary_id            CHAR(36)     NOT NULL,
    session_id            CHAR(36)     NOT NULL,
    creation_time         BIGINT       NOT NULL,
    last_access_time      BIGINT       NOT NULL,
    max_inactive_interval INT          NOT NULL,
    expiry_time           BIGINT       NOT NULL,
    principal_name        VARCHAR(100),
    CONSTRAINT spring_session_pk PRIMARY KEY (primary_id)
);

CREATE UNIQUE INDEX spring_session_ix1 ON spring_session (session_id);
CREATE INDEX spring_session_ix2 ON spring_session (expiry_time);
CREATE INDEX spring_session_ix3 ON spring_session (principal_name);

CREATE TABLE spring_session_attributes (
    session_primary_id CHAR(36)     NOT NULL,
    attribute_name     VARCHAR(200) NOT NULL,
    attribute_bytes    BYTEA        NOT NULL,
    CONSTRAINT spring_session_attributes_pk PRIMARY KEY (session_primary_id, attribute_name),
    CONSTRAINT spring_session_attributes_fk FOREIGN KEY (session_primary_id)
        REFERENCES spring_session (primary_id) ON DELETE CASCADE
);
