# trivia-server

The server of the live trivia game: NestJS, TypeScript (strict) and Postgres.

## Running

Needs Node 24 or later. All commands run in `trivia-server/`.

```sh
npm install
cp .env.example .env      # then fill in the values
docker compose up -d      # Postgres, or without Docker: npm run db:dev (its own terminal)
npm run migrate           # builds, then applies new migrations
npm run build
npm start
curl http://localhost:3000/health
```

`GET /health` answers `200 {"status":"ok","database":"up"}`, or
`503 {"status":"error","database":"down"}` when Postgres does not answer.

Configuration comes from environment variables only (`.env` is loaded by the npm scripts):
`DATABASE_URL` (required) and `PORT` (default 3000).

## Scripts

| Script | Does |
| --- | --- |
| `npm run build` | Compiles to `dist/` |
| `npm start` | Runs the build |
| `npm run migrate` | Builds and applies new migrations |
| `npm run db:dev` | Local Postgres without Docker, data in `.pgdata/` |
| `npm test` | All tests, against a real Postgres |
| `npm run lint` | ESLint, dependency rules, type check (tests included) |

## Layout

```
src/
  main.ts, app.ts, app.module.ts   # bootstrap and wiring
  config/                          # the only reader of environment variables
  core/                            # app-wide, never imports a feature
    client-domain.ts               # the door to the client's domain code
    database/                      # DATABASE token, pg pool, migration runner
  features/<feature>/
    domain/                        # pure rules and interfaces: no NestJS, no pg
    data/                          # repositories (SQL) implementing domain interfaces
    api/                           # controllers and gateways, DTO checks
    <feature>.module.ts            # binds interfaces to implementations
migrations/                        # NNNN_name.sql
test/                              # test database helpers and the built-server check
```

`api -> domain <- data`. A feature never imports another feature; share through `core/`.
`npm run lint:arch` checks this.

## Adding a feature

1. `domain/`: the interface of what the feature needs stored, a `Symbol` token for it, and the rules.
2. `data/`: a class implementing it, with `@Inject(DATABASE) database: Database`. `query(sql, params)`
   returns rows; use `transaction()` for several statements that must succeed together.
   Always pass values as `$1` parameters.
3. `api/`: the controller, injecting the domain token.
4. `<feature>.module.ts`, then add it to the imports in `app.module.ts`.
5. A migration, if it needs tables.

## Database access and migrations

Plain SQL over [`pg`](https://node-postgres.com), no ORM. Migrations are files named
`migrations/NNNN_name.sql`. `npm run migrate` applies those not yet recorded in `schema_migrations`,
in name order, each in its own transaction, under an advisory lock. The server does not migrate on
start. Never edit a migration that has been applied; add a new one. Two files with the same number are
rejected (renumber after merging branches). A statement that cannot run inside a transaction, such as
`CREATE INDEX CONCURRENTLY`, is not supported.

## Reusing the client's domain code

Validation, phone normalization and `GameCore` live in `../trivia-game/src/app/core/domain` and are
compiled into this server, not copied. Import them from `src/core/client-domain.ts` only; add a line
there for a new domain file. This has two consequences:

- The build output mirrors the repository: `dist/trivia-server/` and `dist/trivia-game/`.
- The server is built as CommonJS, because the client's imports have no file extensions.

That code must stay free of Angular, DOM-only APIs and npm dependencies.

## Tests

`npm test` starts a throwaway Postgres (the `embedded-postgres` package, no Docker needed), or uses
`TEST_DATABASE_URL` when it is set in the environment. Each spec creates its own empty database:

```ts
const database = await createTestDatabase(); // test/support/test-database.ts
await runMigrations(database.url, MIGRATIONS_DIR);
const app = await createApp({ databaseUrl: database.url, port: 0 });
// ...
await app.close();
await database.drop();
```

Specs sit next to the code as `*.spec.ts`.
