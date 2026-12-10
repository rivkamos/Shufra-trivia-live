import type { Environment } from './environment.model';

/** `ng serve -c http`: the data comes from trivia-server, reached through the dev proxy. */
export const environment: Environment = { dataGateway: 'http', apiUrl: '/api' };
