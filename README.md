# Leaf & Lore

A reading tracker that grows a leaf every time you read. Hit your page goal and you get a full green leaf. Read less and it comes out smaller and paler.

<p>
  <img src="docs/screenshot.webp" alt="Reading log with a cluster of leaves" height="360">
  <img src="docs/phone.webp" alt="Leaf & Lore on a phone with saved reflections" height="360">
</p>

Still a work in progress and not online yet. Logging sessions, accounts and the demo work. Next up is deploying it, then letting people add their own books.

More about how I'm building it: https://rison.dehip.dev/projects/leaflore/

## Running it

You need Java 21, Node 24 and Docker.

```
docker compose up -d
cd backend && ./mvnw spring-boot:run
```

In another terminal:

```
cd frontend
npm install
npm run dev
```

Open http://localhost:5173 and pick the demo garden to try it without an account.

## Tests

```
cd backend && ./mvnw test
cd frontend && npm test
cd frontend && npm run test:browser
```

Run each line from the repo root. Docker has to be running for the backend tests, since they use a real Postgres
database. The browser test checks the page layout and needs Google Chrome installed.

## Secret scan

[gitleaks](https://github.com/gitleaks/gitleaks) checks for passwords, keys and tokens in three places: CI scans
every commit, `scripts/check.sh` scans the current branch, and an optional pre-commit hook stops a secret before it
is committed. To turn the hook on:

```
brew install gitleaks
cp scripts/pre-commit .git/hooks/pre-commit && chmod +x .git/hooks/pre-commit
```

A fake value in a test can end its line with a `gitleaks:allow` comment.

`scripts/banned-words.sh` keeps a private list of words out of commit messages, branch names, file names and code.
The list stays out of the repo, one word per line in `.git/info/banned-words`. `scripts/check.sh` runs it on the
current branch, and an optional commit-msg hook runs it on every commit:

```
cp scripts/commit-msg .git/hooks/commit-msg && chmod +x .git/hooks/commit-msg
```

## Built with

Spring Boot, PostgreSQL, React, TypeScript
