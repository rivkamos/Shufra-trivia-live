import { Injectable, signal } from '@angular/core';

export const SERVER_UNREACHABLE = 'לא הצלחנו להתחבר לשרת. נסו שוב.';

/** Set when a route guard could not ask the server, so the page it redirects to can say so. */
@Injectable({ providedIn: 'root' })
export class ServerStatus {
  readonly unreachable = signal(false);
}
