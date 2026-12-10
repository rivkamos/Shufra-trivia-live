# TriviaGame

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 22.3.0.

## Google login

"התחברות עם Google" is real OAuth 2.0, handled by `trivia-server` (setup in its README):
`GoogleAuthDataGateway` sends the browser to `/api/auth/google`, and `proxy.conf.json` forwards `/api`
to the server on port 3000. Without the server running, the button does not work.

Everything else is still the in-memory mock (until the server tickets), so email/password accounts and
game data live only in the page and vanish on reload. A Google session survives a reload.
Until password accounts move to the server, the server does not know about them, so "one email is one
account" holds across the two sign-in methods only within one page load.

Still open for the email/password server ticket: mark an address verified (until then Google will not
join such an account), and let a Google-only organizer add a password.

## Development server

To start a local development server, run:

```bash
ng serve
```

Once the server is running, open your browser and navigate to `http://localhost:4200/`. The application will automatically reload whenever you modify any of the source files.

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
