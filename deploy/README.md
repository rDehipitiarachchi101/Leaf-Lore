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

    deploy/build.sh    # prints the TAG to use below
    export TAG=PASTE_IT_HERE DOMAIN=localhost DB_PASSWORD=local-only DB_ADMIN_PASSWORD=local-admin
    docker compose -f deploy/compose.prod.yml -p leaflore-rehearsal up -d
    curl -ki https://localhost/api/nope     # 401 from Spring, not a web page
    curl -ki https://localhost/some/page    # 200 and index.html
    docker compose -f deploy/compose.prod.yml -p leaflore-rehearsal down -v

`down -v` deletes the database. Only ever use it for this local check, never on the server. The project
name `leaflore-rehearsal` keeps this stack's data apart from every other one.

## First deploy

1. **Mac**: copy the deploy files.

        ssh ubuntu@SERVER mkdir -p leaflore
        scp deploy/compose.prod.yml deploy/init-db.sql deploy/Caddyfile deploy/backup.sh deploy/version.sh \
          deploy/.env.example ubuntu@SERVER:leaflore/

2. **Server**: create the settings file and fill it in. Generate two different database passwords.

        cd ~/leaflore && cp .env.example .env && chmod 600 .env && nano .env

3. Follow "Every deploy" below.

## Uptime check

An outside service requests `https://DOMAIN/api/health` every few minutes and emails you when it fails.

- It answers 200 `{"status":"up"}` when the app and its database work, and 503 `{"status":"down"}` when
  the database has not answered for 15 seconds. If the backend is stopped, Caddy answers 502 instead. If
  the whole server is down, nothing answers. The service counts all of these as down.
- It is the only `/api` route besides `/api/auth/*` that works without logging in, and it never says why
  something is down. For that, read the backend's log on the server.
- The app checks the database itself every 5 seconds, on a connection of its own, and the address only
  reports the latest result. It says whether Postgres accepts a new connection and answers, not whether the app has a
  free one. So
  GET and HEAD requests to it never reach Postgres, however many there are and whatever cookies they
  carry. Any other method is refused, but only after its session cookie, if it has one, is looked up there.

Set it up once the site is live, with a free [UptimeRobot](https://uptimerobot.com) account:

1. Create the account with an email you read, and confirm the address.
2. Add a new monitor of type **HTTP(s)**, with the URL `https://DOMAIN/api/health` and a 5-minute interval.
3. Turn on email alerts for it.
4. Test it once. **Server**: `docker compose -f compose.prod.yml stop backend`, and wait for the "down" email
   (up to about 10 minutes). Then `docker compose -f compose.prod.yml start backend`, and wait for "up".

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

Every version is tagged with the git commit it was built from, and both images share that tag.

1. **Mac**: check out the commit to deploy, build it, and send the images over. The script refuses to run
   with uncommitted changes. Needs an Apple Silicon Mac, since the server is ARM too.

        deploy/build.sh    # prints TAG=...
        TAG=PASTE_IT_HERE
        docker save leaflore-web:$TAG leaflore-backend:$TAG | gzip | ssh ubuntu@SERVER 'gunzip | docker load'

   If `compose.prod.yml`, `Caddyfile`, `backup.sh` or `version.sh` changed, copy them over too, as in "First deploy".

2. **Server**: if this version adds a file to `backend/src/main/resources/db/migration`, take a backup
   first with `~/leaflore/backup.sh`. Rolling back may need it. (Skip this on the first deploy.)

3. **Server**: set the new version. This puts the tag in `.env` and adds a line to `deploys.log`.

        cd ~/leaflore
        ./version.sh use PASTE_THE_TAG_HERE

4. **Server**: start the new version and check it.

        docker compose -f compose.prod.yml up -d
        docker compose -f compose.prod.yml ps
        docker compose -f compose.prod.yml logs --tail 50 backend

5. **Server**: record how it did. The next `use` is refused until you have.

        ./version.sh works    # or: ./version.sh failed

Every line in `deploys.log` ends with the version to go back to: the last one recorded as working, never the
one that is set now or one that turned out bad. So the last line is also right after a rollback or several
failed deploys.

Older images stay on the server. Keep at least the last three versions and always the one the last line of
`deploys.log` says to go back to, and remove older ones by tag so they don't fill the disk. Don't use `docker image prune -a`: it deletes every version that isn't
running, including the one you would roll back to.

    docker images 'leaflore-*'
    docker rmi leaflore-web:OLD_TAG leaflore-backend:OLD_TAG

## Roll back

**Server**: record that the version is bad. The line this prints names it (BAD_TAG), then the version to go
back to (GOOD_TAG).

    cd ~/leaflore
    ./version.sh failed

Then check whether the bad version changed the database. **Mac**, from the repo root:

    git diff --stat GOOD_TAG BAD_TAG -- backend/src/main/resources/db/migration

**Nothing listed, or the migration only added things the old code can ignore** (a new table, or a new
column that is optional or has a default). Go back to the old version.

**Mac**: put its deploy files back first. The tag only covers the images, so a bad `Caddyfile`,
`compose.prod.yml` or `backup.sh` would otherwise stay. (`version.sh` stays as it is: it holds no settings.)

    git archive GOOD_TAG:deploy compose.prod.yml Caddyfile backup.sh | ssh ubuntu@SERVER 'tar -x -C leaflore'

This replaces edits made on the server. If you added a folder to the `PATH` line of `backup.sh` there (see
"Backups"), add it again.

**Server**: set the good version, start it, and record it with `./version.sh works` once it looks right.

    ./version.sh use GOOD_TAG
    docker compose -f compose.prod.yml up -d
    docker compose -f compose.prod.yml ps
    docker compose -f compose.prod.yml logs --tail 50 backend

**The migration removed, renamed or changed something, or added a required column with no default.**
Going back to the old images does not undo a migration: the database keeps the new schema. The old code
may refuse to start, or start and then fail when someone saves. If it refuses, Docker keeps restarting it,
so `ps` shows `health: starting` over and over, and the log says `Schema validation: missing column`.
Pick one:

- **Fix forward (usually better).** Correct the problem in a new commit, with a new migration if the
  schema is wrong, and deploy that. Nothing is lost. Never edit a migration that has already run.
- **Go back to the backup taken before the deploy.** Everything written since then is lost. Put
  the old deploy files back with the `git archive` command above and set the old version with
  `./version.sh use GOOD_TAG`, then follow "Restore" below with that dump. In its step 5, run
  `docker compose -f compose.prod.yml up -d` instead of `start backend`, which would start the bad
  version again. For the same reason, if its step 3 fails, leave the backend stopped, then fix the cause and
  restore again, or fix forward. Once the site looks right, record it with `./version.sh works`.

To avoid the hard case, change the schema in two deploys: add the new thing first, and remove the old
one in a later deploy, once no version you might roll back to still uses it.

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
one. **Mac**, from the repo root, all in one new terminal:

1. Start the stack. Go on once `ps` shows `backend` as healthy, since it creates the tables first.

        deploy/build.sh    # prints the TAG to use below
        export TAG=PASTE_IT_HERE DOMAIN=localhost DB_PASSWORD=local-only DB_ADMIN_PASSWORD=local-admin
        export COMPOSE_PROJECT_NAME=leaflore-rehearsal BACKUP_LOCAL_DIR=$HOME/leaflore-practice
        docker compose -f deploy/compose.prod.yml -p leaflore-rehearsal up -d
        docker compose -f deploy/compose.prod.yml -p leaflore-rehearsal ps

2. Back it up. `BACKUP_LOCAL_DIR` saves the dump in that folder instead of uploading it.
   `COMPOSE_PROJECT_NAME` must be the project name the stack was started with (`-p`). Without it,
   `backup.sh` looks for `leaflore-prod`.

        mkdir -p "$BACKUP_LOCAL_DIR" && deploy/backup.sh

3. Follow "Restore" from step 2, but skip its `cd ~/leaflore`. Use `-f deploy/compose.prod.yml -p
   leaflore-rehearsal` in place of `-f compose.prod.yml`, and the dump's full path in place of `FILE.dump`.

4. Remove the stack with its database, and the practice dumps. Then close the terminal, so its settings
   don't reach anything else.

        docker compose -f deploy/compose.prod.yml -p leaflore-rehearsal down -v
        rm -r "$HOME/leaflore-practice"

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
