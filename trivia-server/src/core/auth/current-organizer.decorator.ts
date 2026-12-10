import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { AuthenticatedRequest } from './auth.guard';
import type { SignedInOrganizer } from './session-store';

/** The signed-in organizer, on a route protected by AuthGuard. */
export const CurrentOrganizer = createParamDecorator(
  (_data: unknown, context: ExecutionContext): SignedInOrganizer => {
    const { organizer } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    // A route that forgot the guard must fail, not run as nobody.
    if (!organizer) throw new Error('@CurrentOrganizer() needs @UseGuards(AuthGuard)');
    return organizer;
  },
);
