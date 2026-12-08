# Leaf & Lore

A reading tracker that grows a leaf every time you read. Hit your page goal and you get a full green leaf. Read less and it comes out smaller and paler.

![Reading log with a cluster of leaves](docs/screenshot.webp)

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
```

Docker has to be running, since the tests use a real Postgres database.

## Built with

Spring Boot, PostgreSQL, React, TypeScript
