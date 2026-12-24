# Deploying Leaf & Lore

One server runs three containers:

    browser --https--> Caddy --/api/*--> Spring Boot --> Postgres
                         \--everything else--> React files

Commands marked **Mac** run from the repo root on your machine; **server** means over SSH.
Replace `SERVER` with the server's address.

## What the server needs

- EC2 `t4g.small` (ARM, 2 GB), Ubuntu LTS, 20 GB encrypted disk, and an Elastic IP so its address never changes.
- Firewall (security group): ports 80 and 443 from anywhere, port 22 from your own IP only.
- Docker with the Compose plugin, and the AWS CLI.
- A DNS `A` record pointing the domain at the Elastic IP.
- A private S3 bucket with a lifecycle rule that deletes backups after 30 days.
- An IAM role on the server that allows only `s3:PutObject` on that bucket. A hacked server then can't read
  or delete old backups.

## Check the Caddyfile (Mac)

Syntax:

    docker run --rm -e DOMAIN=localhost -v "$PWD/deploy/Caddyfile:/etc/caddy/Caddyfile:ro" \
      caddy:2-alpine caddy validate --config /etc/caddy/Caddyfile

The whole stack, at https://localhost (your browser will warn about the local certificate; that's expected):

    DOMAIN=localhost DB_PASSWORD=local-only DB_ADMIN_PASSWORD=local-admin \
      docker compose -f deploy/compose.prod.yml up --build -d
    curl -ki https://localhost/api/nope     # 401 from Spring, not a web page
    curl -ki https://localhost/some/page    # 200 and index.html
    DOMAIN=localhost DB_PASSWORD=local-only DB_ADMIN_PASSWORD=local-admin \
      docker compose -f deploy/compose.prod.yml down -v

`down -v` deletes the database. Only ever use it for this local check, never on the server.

## First deploy

1. **Mac**: copy the deploy files.

        ssh ubuntu@SERVER mkdir -p leaflore
        scp deploy/compose.prod.yml deploy/init-db.sql deploy/Caddyfile deploy/backup.sh deploy/.env.example \
          ubuntu@SERVER:leaflore/

2. **Server**: create the settings file and fill it in. Generate two different database passwords.

        cd ~/leaflore && cp .env.example .env && chmod 600 .env && nano .env

3. Follow "Every deploy" below.

## Database roles

- `leaflore` is a normal role that owns the app's database. The app, migrations, backups and restores use it.
- `postgres` is the superuser, for admin work only, such as creating, renaming and dropping databases
  during a restore (`leaflore` can't create databases):

        docker compose -f compose.prod.yml exec db psql -U postgres

Both passwords and `init-db.sql` are used only the first time Postgres starts. Changing `DB_PASSWORD`
in `.env` alone later locks the backend out.

**Server**: to change the app's password (the site is down briefly while the database and backend restart):

1. Set it in Postgres. This prompts for the new password.

        docker compose -f compose.prod.yml exec db psql -U postgres -c '\password leaflore'

2. Put the same value in `.env` as `DB_PASSWORD`, then restart with it.

        docker compose -f compose.prod.yml up -d --no-build

If `db` is unhealthy on the first start, read its log (`docker compose -f compose.prod.yml logs db`).
If it says the `leaflore` role does not exist, the setup file failed. Fix the cause, run it again, then
repeat the `up` command:

    docker compose -f compose.prod.yml exec db psql -U postgres -d leaflore -v ON_ERROR_STOP=1 \
      -f /docker-entrypoint-initdb.d/init-db.sql

## Every deploy

1. **Mac**: build the images and send them over. Needs an Apple Silicon Mac, since the server is ARM too.

        docker build -t leaflore-backend backend
        docker build -t leaflore-web frontend
        docker save leaflore-web leaflore-backend | gzip | ssh ubuntu@SERVER 'gunzip | docker load'

2. **Server**: start the new version and check it.

        cd ~/leaflore
        docker compose -f compose.prod.yml up -d --no-build
        docker compose -f compose.prod.yml ps
        docker compose -f compose.prod.yml logs --tail 50 backend

## Backups

**Server**, once: check that cron will find the tools. Both paths must sit in a folder on the `PATH`
line at the top of `backup.sh` (`/usr/local/bin`, `/usr/bin`, `/snap/bin` and so on); if one doesn't,
add that folder there.

    command -v docker aws

**Server**: run one by hand, then schedule it with `crontab -e`:

    ~/leaflore/backup.sh
    0 8 * * * $HOME/leaflore/backup.sh >> $HOME/leaflore/backup.log 2>&1

Each run ends with one dated line, `OK backed up to ...` or `BACKUP FAILED (exit N)`, and a failed run
exits non-zero. A successful run also writes the time to `~/leaflore/LAST_BACKUP_OK`.

**Server**, once: so a failed or skipped backup shows up when you log in, add this line to `~/.profile`.
It warns if no backup has succeeded in the last 26 hours:

    [ -n "$(find ~/leaflore/LAST_BACKUP_OK -mmin -1560 2>/dev/null)" ] || echo "WARNING: no successful Leaf & Lore backup in 26 hours, see ~/leaflore/backup.log"

The morning after the first scheduled run, check that it really worked:

- **Mac**: list the bucket (the server can only upload, not list) and look for a new dump with today's date.

        aws s3 ls s3://BUCKET/

- **Server**: `tail -3 ~/leaflore/backup.log` ends with an `OK` line.

Practise the restore below on a throwaway local stack now and then, so a real one is never the first
one. **Mac**, in the terminal where you started the stack from "Check the Caddyfile", since `backup.sh`
needs the same settings:

    export COMPOSE_PROJECT_NAME=leaflore-rehearsal BACKUP_LOCAL_DIR=$HOME/leaflore-practice
    export DOMAIN=localhost DB_PASSWORD=local-only DB_ADMIN_PASSWORD=local-admin
    mkdir -p "$BACKUP_LOCAL_DIR" && deploy/backup.sh

`BACKUP_LOCAL_DIR` saves the dump in that folder instead of uploading it. `COMPOSE_PROJECT_NAME` must be
the project name the stack was started with (`-p`). Without it, `backup.sh` looks for `leaflore-prod`.
Then follow "Restore" from step 2, with `-f deploy/compose.prod.yml -p leaflore-rehearsal` in place of
`-f compose.prod.yml`, and the dump's full path in place of `FILE.dump`.

Backups leave out login sessions, so a restore logs everyone out. Dumps made before this rule was added
still contain logins. Each stays valid for as long as its owner keeps using the site (the 14 days restart
with every use), so treat those dumps as secrets until the bucket's 30-day rule deletes them.

## Restore

This replaces the live data with a dump. Any dump works, old or new. The dump goes into a fresh database
first, and the live one is swapped out only once that worked, so a failed restore changes nothing. With a small database, the site is down for well under a minute.

1. **Mac**: download the dump from S3 and copy it over.

        scp FILE.dump ubuntu@SERVER:leaflore/
        ssh ubuntu@SERVER chmod 600 leaflore/FILE.dump

2. **Server**: stop the backend, and make an empty database to restore into.

        cd ~/leaflore
        docker compose -f compose.prod.yml stop backend
        docker compose -f compose.prod.yml exec db psql -U postgres -v ON_ERROR_STOP=1 \
          -c 'DROP DATABASE IF EXISTS leaflore_restore' -c 'CREATE DATABASE leaflore_restore OWNER leaflore'

3. Restore into it as one transaction, then empty the session tables (older dumps still hold logins).

        docker compose -f compose.prod.yml exec -T db pg_restore -U leaflore -d leaflore_restore \
            --single-transaction --exit-on-error < FILE.dump &&
          docker compose -f compose.prod.yml exec db psql -U leaflore -d leaflore_restore -v ON_ERROR_STOP=1 \
            -c 'TRUNCATE spring_session, spring_session_attributes' &&
          echo RESTORED

   No `RESTORED` at the end means it failed, and the live database was never touched. Read the error,
   drop `leaflore_restore` as in step 2, and `start backend` again.

4. Swap the databases. The old one stays as `leaflore_old` in case you need to go back.

        docker compose -f compose.prod.yml exec db psql -U postgres -v ON_ERROR_STOP=1 -c "
          SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'leaflore' AND pid <> pg_backend_pid();
          ALTER DATABASE leaflore RENAME TO leaflore_old;
          ALTER DATABASE leaflore_restore RENAME TO leaflore"

   The three statements run as one transaction, so the swap happens completely or not at all. If it
   says the database "is being accessed by other users" (the health check connects every few seconds),
   run it again. If it says `leaflore_old` already exists, an earlier restore was never finished: drop
   it with the command in step 6 first.

5. Start the backend and check it. For an older dump, Flyway brings the schema up to date as it starts.

        docker compose -f compose.prod.yml start backend
        docker compose -f compose.prod.yml ps
        docker compose -f compose.prod.yml logs --tail 50 backend

6. Once the site looks right, drop the old database and delete both copies of the dump, since each
   holds private reflections: `rm FILE.dump` here, and the downloaded file on your Mac.

        docker compose -f compose.prod.yml exec db psql -U postgres -c 'DROP DATABASE leaflore_old WITH (FORCE)'

   To go back instead, before that drop: stop the backend, run this, then start the backend.

        docker compose -f compose.prod.yml exec db psql -U postgres -v ON_ERROR_STOP=1 -c "
          SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'leaflore' AND pid <> pg_backend_pid();
          ALTER DATABASE leaflore RENAME TO leaflore_failed;
          ALTER DATABASE leaflore_old RENAME TO leaflore"

   Once the site looks right again, drop the restored copy. If it stays, the next undo fails because
   the name is taken:

        docker compose -f compose.prod.yml exec db psql -U postgres -c 'DROP DATABASE leaflore_failed WITH (FORCE)'

The restore runs as `leaflore`, so the app still owns its tables afterwards.
