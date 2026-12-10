import { Module, type DynamicModule } from '@nestjs/common';
import { AuthController } from './api/auth.controller';
import { GOOGLE_SIGN_IN, GoogleAuthController } from './api/google-auth.controller';
import { GoogleTokenExchange } from './data/google-token-exchange';
import { PgGoogleAccountRepository } from './data/pg-google-account-repository';
import { GOOGLE_ACCOUNTS, type GoogleAccountRepository } from './domain/google-account-repository';
import type { GoogleOAuthConfig } from './domain/google-identity';
import { GoogleSignIn } from './domain/google-sign-in';
import { Argon2PasswordHasher } from './data/argon2-password-hasher';
import { PgOrganizerRepository } from './data/pg-organizer-repository';
import { Accounts } from './domain/accounts';
import { LoginLimiter } from './domain/login-limiter';
import { SignUpLimiter } from './domain/sign-up-limiter';
import { ORGANIZERS, type OrganizerRepository } from './domain/organizer-repository';
import { PASSWORD_HASHER, type PasswordHasher } from './domain/password-hasher';

@Module({})
export class AuthModule {
  /** Without a Google configuration the server runs, and Google sign-in reports it is unavailable. */
  static forRoot(google: GoogleOAuthConfig | undefined): DynamicModule {
    return {
      module: AuthModule,
      controllers: [AuthController, GoogleAuthController],
      providers: [
        { provide: ORGANIZERS, useClass: PgOrganizerRepository },
        { provide: PASSWORD_HASHER, useClass: Argon2PasswordHasher },
        {
          provide: Accounts,
          useFactory: (organizers: OrganizerRepository, hasher: PasswordHasher) =>
            new Accounts(organizers, hasher),
          inject: [ORGANIZERS, PASSWORD_HASHER],
        },
        { provide: LoginLimiter, useFactory: () => new LoginLimiter() },
        { provide: SignUpLimiter, useFactory: () => new SignUpLimiter() },
        { provide: GOOGLE_ACCOUNTS, useClass: PgGoogleAccountRepository },
        {
          provide: GOOGLE_SIGN_IN,
          useFactory: (accounts: GoogleAccountRepository) =>
            google ? new GoogleSignIn(google, new GoogleTokenExchange(google), accounts) : null,
          inject: [GOOGLE_ACCOUNTS],
        },
      ],
    };
  }
}
