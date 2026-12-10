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
`DATABASE_URL` (required), `PORT` (default 3000), `COOKIE_SECURE` (default `true`) and `TRUST_PROXY`
(default off); see below for the last two.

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
    auth/                          # sessions, AuthGuard, @CurrentOrganizer(), CSRF check
    api-error.ts                   # refusals in the client's { ok: false, error } shape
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

## HTTP API, sessions and protected routes

Every route is under `/api` (`/health` is not), so the client's dev proxy keeps one origin.

| Route | Answers |
| --- | --- |
| `POST /api/auth/signup` | 201; 400 `invalid-input`; 409 `duplicate-email`; 429 `too-many-attempts` |
| `POST /api/auth/login` | 200; 400 `invalid-input`; 401 `invalid-credentials`; 429 `too-many-attempts` |
| `POST /api/auth/logout` | 204 |
| `GET /api/auth/me` | 200; 401 `not-signed-in` |

Success bodies are `{ "ok": true, "organizer": { "email" } }`, refusals `{ "ok": false, "error" }`.

- Passwords are hashed with argon2id. The session is a random token in an HttpOnly, `SameSite=Lax`
  cookie (7 days); only its SHA-256 is stored.
- CSRF: every request that is not GET, HEAD or OPTIONS needs the `x-csrf-protection` header, on all
  routes, or gets 403 `csrf`. Do not enable CORS: that is what stops other sites from sending it.
- `COOKIE_SECURE=false` is only for plain-HTTP development from another device. Browsers accept the
  secure cookie on `http://localhost`.
- Failed logins are limited per email and address (5) and per address (30) in 15 minutes, and
  sign-ups per address (20). The counters are in memory, at most 10,000 per limiter.

### Behind a reverse proxy

The limits count by client address. Behind a proxy (the Angular dev proxy, or the one that serves the
client and the API on one origin in production) every request comes from the proxy, so all clients
share one limit until you set `TRUST_PROXY` to what may name the client in `X-Forwarded-For`:

- a list of the proxy's addresses or subnets, or `loopback`, `linklocal`, `uniquelocal`. Use
  `TRUST_PROXY=loopback` with the dev proxy (`proxy.conf.json` has `xfwd`) or a proxy on this machine;
- or the number of proxies in front, only if the server cannot be reached except through them.

The proxy must set or append `X-Forwarded-For` (nginx:
`proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`). Leave it off without a proxy:
otherwise any client can type a new address for each attempt.

A protected route:

```ts
@Controller('games')
@UseGuards(AuthGuard) // core/auth/auth.guard
export class GamesController {
  @Get()
  list(@CurrentOrganizer() organizer: SignedInOrganizer) {
    // organizer.id is the owner column; always filter by it in SQL.
  }
}
```

Refuse with `throw apiError(404, 'not-found')` (`core/api-error`). For a Socket.IO handshake, pass
`sessionTokenFrom(cookieHeader)` to the `SESSIONS` store, and check the `Origin` header: the CSRF
header does not cover WebSockets.

## Games, questions and the question bank

All routes need a session except the demo game. Each organizer sees only their own data; anyone
else's id answers 404 `not-found`. `:index` is the question's position, from 0.

| Route | Does |
| --- | --- |
| `GET`, `POST /api/games` | list, create |
| `POST /api/games/:gameId/duplicate` | copy a game |
| `GET /api/games/:gameId/playable` | the game ready to run (404 until it has questions) |
| `POST /api/games/:gameId/questions` | add a question |
| `PUT`, `DELETE /api/games/:gameId/questions/:index` | edit, delete |
| `POST /api/games/:gameId/questions/:index/move` | `{ "direction": "up" \| "down" }` |
| `POST /api/games/:gameId/questions/:index/bank` | save to the bank |
| `GET /api/question-bank` | the bank |
| `POST /api/games/:gameId/import-from-bank` | `{ "bankIds": [] }` |
| `GET /api/demo-game` | the demo game |

The rules are the client's, and an image's bytes must also match its declared type. An image is a
data URL of at most 400,000 characters; a JSON body over 1mb gets 413.

Limits, from the client's domain: 50 games per organizer (409 `too-many-games`), 100 questions per
game (400 `too-many-questions`), 200 bank questions (400 `bank-full`), 100 characters in a game's
title (400 `title-too-long`) and 300 in a question (400 `text-too-long`). A copy's title is shortened
to fit. Room codes are shared by all organizers; 409 `no-free-room-code` when all 9,000 are held.

## Participant lists

Signed-in organizers only; another organizer's list answers 404 `not-found`.

| Route | Body |
| --- | --- |
| `GET /api/participant-lists` | |
| `POST /api/participant-lists` | `{ name }` |
| `POST /api/participant-lists/:listId/participants` | `{ name, phone }` |
| `PUT` or `DELETE /api/participant-lists/:listId/participants/:participantId` | `{ name, phone }` for `PUT` |
| `POST /api/participant-lists/:listId/import` | `{ entries: [{ name, phone }] }`, up to 2mb for a signed-in request with the CSRF header, else 100kb |

Names are at most 100 characters and a list holds at most 5,000 participants; the rules are in the
client domain's `participant-input.ts`. Writers of one list take turns.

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
`TEST_DATABASE_URL` when it is set in the environment or in `.env`. Each spec creates its own empty database:

```ts
const database = await createTestDatabase(); // test/support/test-database.ts
await runMigrations(database.url, MIGRATIONS_DIR);
const app = await createApp({ databaseUrl: database.url, port: 0 });
// ...
await app.close();
await database.drop();
```

For HTTP tests, `startTestApp()` (`test/support/test-app.ts`) does all of that and gives clients that
keep cookies and send the CSRF header:

```ts
const server = await startTestApp();
const dana = await server.signedInClient(); // a newly registered organizer
await dana.post('/api/games', { title: '...' });
await server.client().get('/api/games'); // signed out
await server.close();
```

Specs sit next to the code as `*.spec.ts`.

## Google sign-in

OAuth 2.0 authorization code flow with PKCE, `state` and `nonce`. `GET /api/auth/google` redirects
to Google; `GET /api/auth/google/callback` verifies the answer, starts the same session password login
uses, and redirects to `/organizer` or `/?authError=...`.

Setup: in [Google Cloud Console](https://console.cloud.google.com/apis/credentials) create an OAuth
client ID of type "Web application" with the redirect URI
`http://localhost:4200/api/auth/google/callback`, set the three `GOOGLE_*` variables in `.env`, and
run the client with `ng serve -c http`.

A Google sign-in joins an existing account only when that account's address is verified and Google
runs the mailbox. Password sign-up does not verify addresses yet, so such an account is refused.
