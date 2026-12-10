import type { DataGatewayKind } from '../app/core/data/provide-data-gateway';

export interface Environment {
  readonly dataGateway: DataGatewayKind;
  /** Where the server's API is. Same origin as the app, so the session cookie is sent. */
  readonly apiUrl: string;
}
