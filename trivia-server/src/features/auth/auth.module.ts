import { Module } from '@nestjs/common';
import { AuthController } from './api/auth.controller';
import { Argon2PasswordHasher } from './data/argon2-password-hasher';
import { PgOrganizerRepository } from './data/pg-organizer-repository';
import { Accounts } from './domain/accounts';
import { LoginLimiter } from './domain/login-limiter';
import { SignUpLimiter } from './domain/sign-up-limiter';
import { ORGANIZERS, type OrganizerRepository } from './domain/organizer-repository';
import { PASSWORD_HASHER, type PasswordHasher } from './domain/password-hasher';

@Module({
  controllers: [AuthController],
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
  ],
})
export class AuthModule {}
