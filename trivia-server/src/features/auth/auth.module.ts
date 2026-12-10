import { Module, type DynamicModule } from '@nestjs/common';
import {
  APP_ORIGIN,
  AuthController,
  GOOGLE_SIGN_IN,
  SESSIONS_SERVICE,
} from './api/auth.controller';
import { GoogleTokenExchange } from './data/google-token-exchange';
import { PgAccountRepository, PgSessionRepository } from './data/pg-auth-repositories';
import {
  ACCOUNTS,
  SESSION_REPOSITORY,
  type AccountRepository,
  type SessionRepository,
} from './domain/accounts';
import {
  TOKEN_EXCHANGE,
  type GoogleOAuthConfig,
  type TokenExchange,
} from './domain/google-identity';
import { GoogleSignIn } from './domain/google-sign-in';
import { Sessions } from './domain/sessions';

@Module({})
export class AuthModule {
  /** Without a Google configuration the server runs, and Google sign-in reports it is unavailable. */
  static forRoot(google: GoogleOAuthConfig | undefined): DynamicModule {
    return {
      module: AuthModule,
      controllers: [AuthController],
      providers: [
        { provide: ACCOUNTS, useClass: PgAccountRepository },
        { provide: SESSION_REPOSITORY, useClass: PgSessionRepository },
        {
          provide: SESSIONS_SERVICE,
          useFactory: (repository: SessionRepository) => new Sessions(repository),
          inject: [SESSION_REPOSITORY],
        },
        { provide: TOKEN_EXCHANGE, useFactory: () => google && new GoogleTokenExchange(google) },
        {
          provide: GOOGLE_SIGN_IN,
          useFactory: (exchange: TokenExchange, accounts: AccountRepository, sessions: Sessions) =>
            google ? new GoogleSignIn(google, exchange, accounts, sessions) : null,
          inject: [TOKEN_EXCHANGE, ACCOUNTS, SESSIONS_SERVICE],
        },
        { provide: APP_ORIGIN, useValue: google ? new URL(google.redirectUri).origin : null },
      ],
    };
  }
}
