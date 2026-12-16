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
- `postgres` is the superuser, for admin work only:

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

**Server**: run one by hand, then schedule it with `crontab -e`:

    ~/leaflore/backup.sh
    0 8 * * * $HOME/leaflore/backup.sh >> $HOME/leaflore/backup.log 2>&1

To restore, download a dump from S3 on your Mac, `scp` it to the server, then (this **replaces** the live data):

    docker compose -f compose.prod.yml stop backend
    docker compose -f compose.prod.yml exec -T db pg_restore -U leaflore -d leaflore --clean --if-exists < FILE.dump
    docker compose -f compose.prod.yml start backend

The restore runs as `leaflore`, so the app still owns its tables afterwards.
