# CLAUDE.md — Angular Clean Architecture Guidelines

## 1. Feature-Based Structure
Organize by feature, not by file type.

```
src/app/
  core/        # Singletons: app config, interceptors, guards, global services, tokens
    domain/          # App-wide pure domain shared by features (model, GameCore, validation rules)
    data/            # App-wide abstractions + implementations (DataGateway, answer channel)
    guards/          # Route guards
    testing/         # Test doubles, imported by specs only
    tokens.ts        # App-wide InjectionTokens
  shared/      # Reusable, feature-agnostic UI (components, pipes, directives) + utils
    ui/<name>/<name>.component.ts
  features/
    <feature>/
      domain/          # Models, interfaces, pure business logic (no Angular, no HTTP)
      data/            # API services, repositories, mappers, DTOs
      ui/              # Components (smart containers + dumb presentational)
      <feature>.routes.ts
```

Rules:
- A feature never imports from another feature. Share via `shared/` or `core/`.
- Dependencies point inward: `ui -> domain <- data`. `domain` imports nothing from Angular, UI or data.
- `shared/` must not depend on any feature. `core/` depends on neither `features/` nor `shared/`.
- Feature-specific providers go in the feature's routes file (`providers: [...]`), not in `app.config.ts`.
- `npm run lint:arch` checks these rules (`scripts/check-architecture.mjs`); run it before finishing.

## 2. Layer Responsibilities
- **Domain**: Types, interfaces, pure functions, business rules. Fully unit-testable.
- **Data**: HTTP, storage, channels. Map DTOs to domain models at this boundary. Depend on abstractions (interfaces / `InjectionToken`) so implementations are swappable.
- **UI**: Components render state and dispatch user intent. No business logic, no direct HTTP.
  - Smart components inject services; dumb components use only `input()` / `output()`.

## 3. Angular Conventions
- Standalone components only (no NgModules).
- Signals for state (`signal`, `computed`, `effect`); use `input()` / `output()` functions.
- `ChangeDetectionStrategy.OnPush` on every component.
- Use `inject()` instead of constructor injection.
- Use new control flow (`@if`, `@for` with `track`, `@switch`).
- Prefer `async` pipe or signals over manual subscriptions; always clean up (`takeUntilDestroyed`).
- Strict TypeScript: no `any`, use `readonly`, explicit return types on public APIs.
- Keep components small; extract logic into services or pure functions.

## 4. Performance & Lazy Loading
- Every feature route is lazy loaded: `loadChildren` / `loadComponent` with dynamic `import()`.
- Never eager-import feature code in `app.routes.ts` or `app.config.ts`.
- Use `@defer` for heavy or below-the-fold components.
- Use `NgOptimizedImage` for images.
- Always use `track` in `@for`.
- Avoid heavy computation in templates; use `computed()` or pure pipes.
- Use `provideRouter(routes, withPreloading(PreloadAllModules))` or a custom strategy for likely-next routes.
- Keep bundle small: import specific symbols, avoid large libraries, respect build budgets.

```ts
export const routes: Routes = [
  { path: 'host', loadChildren: () => import('./features/host/host.routes').then(m => m.HOST_ROUTES) },
  { path: 'phone', loadChildren: () => import('./features/phone/phone.routes').then(m => m.PHONE_ROUTES) },
];
// features/host/host.routes.ts
export const HOST_ROUTES: Routes = [
  { path: '', loadComponent: () => import('./ui/host.component').then(m => m.Host) },
];
```

## 5. Security — No Secrets in Code
- **Never** commit secrets: API keys, tokens, passwords, private URLs, connection strings, service-account files.
- Frontend code is public. Anything shipped to the browser is visible; keep real secrets on a backend and call it through an API.
- Use environment files / build-time config for non-secret settings only. Keep `.env*` and local config in `.gitignore`.
- Inject config via `InjectionToken` — never hardcode URLs or keys inside services or components.
- Never log tokens or personal data.
- Do not use `innerHTML`, `bypassSecurityTrust*`, `eval`, or `document.write` unless unavoidable and sanitized.
- Validate and sanitize all user input; never trust data from the network or other windows (validate `postMessage` / `BroadcastChannel` payloads and origin).
- Keep auth tokens out of `localStorage` where possible (prefer HttpOnly cookies); add auth via an HTTP interceptor and protect routes with guards.
- Run `npm audit` regularly and keep dependencies updated.

## 6. State & Data Flow
- Local UI state: signals inside the component.
- Shared feature state: a signal-based service scoped to the feature (`providedIn` the feature route or `'root'` only if truly global).
- Unidirectional flow: UI -> service/action -> state -> UI.
- Expose state read-only (`asReadonly()`); mutate only inside the owning service.

## 7. Naming & Style
- File names: `kebab-case` with role suffix (`game.service.ts`, `leaderboard.component.ts`).
- One concept per file. Classes `PascalCase`, variables/functions `camelCase`, constants `UPPER_SNAKE_CASE`.
- Barrel files (`index.ts`) only to define a feature's public API.

## 8. Testing
- Domain logic: plain unit tests, no TestBed.
- Data layer: mock via the injected abstraction.
- Components: test behavior and rendered output, not implementation details.
- Every bug fix and new rule gets a test.
