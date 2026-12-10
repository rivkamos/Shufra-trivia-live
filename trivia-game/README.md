# TriviaGame

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 22.3.0.

## Google login is mocked (phase A)

The "התחברות עם Google" button does **not** talk to Google. There is no OAuth, consent screen or token check: `MockDataGateway.loginWithGoogle()` signs in one fixed demo identity (`demo.organizer@gmail.com`). It must be replaced by real OAuth in phase B, behind the same `DataGateway.loginWithGoogle()` method (`src/app/core/data/data-gateway.ts`).

One email is one organizer account. A Google sign-in reaches an existing email/password account with the same address; an account created through Google has no password, and email sign-up with its address is refused.

Phase B must also decide:

- Linking: join accounts only when both sides have verified the email. The mock does not verify email at sign-up, so someone could register another person's address first and keep a password on the account its owner later reaches through Google.
- How a Google-only organizer can add a password (for example a reset-password email).
- Failures: the user cancelling or Google refusing needs its own `AuthError` and Hebrew message.

## Development server

To start a local development server, run:

```bash
ng serve
```

Once the server is running, open your browser and navigate to `http://localhost:4200/`. The application will automatically reload whenever you modify any of the source files.

## Running against the server

By default the app runs on the in-memory mock. To use `trivia-server` instead (start it first, on
port 3000; see its README):

```bash
npm run start:http
```

This picks `src/environments/environment.http.ts` and proxies `/api` (`proxy.conf.json`), so the app
and the API share an origin. A production build for the server is `ng build -c production,http`,
served from the same origin as the API.

The proxy forwards each client's address (`"xfwd": true`). Set `TRUST_PROXY=loopback` in the
server's `.env`, or all clients share one login and sign-up limit; see the server's README.

Only sign-up, login, logout and the current organizer work there so far. Other calls fail with
`NotImplementedError`, and there is no Google button. To add one, replace its `pending(...)` line in
`src/app/core/data/http-data-gateway.ts`:

```ts
createGame(input: NewGameInput): Promise<CreateGameResult> {
  return this.send(this.http.post<CreateGameResult>(`${this.api}/games`, input));
}
```

`send` returns a 4xx `{ ok: false, error }` body as the result; the CSRF header is added for you.

## Code scaffolding

Angular CLI includes powerful code scaffolding tools. To generate a new component, run:

```bash
ng generate component component-name
```

For a complete list of available schematics (such as `components`, `directives`, or `pipes`), run:

```bash
ng generate --help
```

## Building

To build the project run:

```bash
ng build
```

This will compile your project and store the build artifacts in the `dist/` directory. By default, the production build optimizes your application for performance and speed.

## Running unit tests

To execute unit tests with the [Vitest](https://vitest.dev/) test runner, use the following command:

```bash
ng test
```

## Running end-to-end tests

For end-to-end (e2e) testing, run:

```bash
ng e2e
```

Angular CLI does not come with an end-to-end testing framework by default. You can choose one that suits your needs.

## Additional Resources

For more information on using the Angular CLI, including detailed command references, visit the [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli) page.

## Google login

With the real server (`ng serve -c http`) the "התחברות עם Google" button is real OAuth 2.0, run by
`trivia-server` (setup in its README). The default build still signs in a fixed demo identity.
