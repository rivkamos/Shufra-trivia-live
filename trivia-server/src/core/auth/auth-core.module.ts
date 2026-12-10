import { Global, Module, type DynamicModule } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthGuard } from './auth.guard';
import { CsrfGuard } from './csrf.guard';
import { PgSessionStore } from './pg-session-store';
import { SECURE_COOKIES, SessionCookie } from './session-cookie';
import { SESSIONS } from './session-store';

/**
 * Global: every feature can use AuthGuard and @CurrentOrganizer() without importing this, and the
 * CSRF check applies to every route.
 */
@Global()
@Module({})
export class AuthCoreModule {
  static forRoot(secureCookies: boolean): DynamicModule {
    return {
      module: AuthCoreModule,
      providers: [
        { provide: SESSIONS, useClass: PgSessionStore },
        { provide: SECURE_COOKIES, useValue: secureCookies },
        { provide: APP_GUARD, useClass: CsrfGuard },
        SessionCookie,
        AuthGuard,
      ],
      exports: [SESSIONS, SessionCookie, SECURE_COOKIES, AuthGuard],
    };
  }
}
