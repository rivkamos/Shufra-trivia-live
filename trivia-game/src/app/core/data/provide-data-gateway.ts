import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { EnvironmentProviders, Provider } from '@angular/core';
import { API_URL } from '../tokens';
import { csrfInterceptor } from './csrf.interceptor';
import { DataGateway } from './data-gateway';
import { HttpDataGateway } from './http-data-gateway';
import { MockDataGateway } from './mock-data-gateway';

export type DataGatewayKind = 'mock' | 'http';

export function provideDataGateway(
  kind: DataGatewayKind,
  apiUrl: string,
): (Provider | EnvironmentProviders)[] {
  if (kind === 'mock') return [{ provide: DataGateway, useClass: MockDataGateway }];
  return [
    { provide: API_URL, useValue: apiUrl },
    provideHttpClient(withInterceptors([csrfInterceptor])),
    { provide: DataGateway, useClass: HttpDataGateway },
  ];
}
