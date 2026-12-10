import type { Environment } from './environment.model';

/** The default build: everything in memory, no server. */
export const environment: Environment = { dataGateway: 'mock', apiUrl: '/api' };
