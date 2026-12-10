import { environment } from '../../../environments/environment';

describe('default configuration', () => {
  it('still runs on the mock until the switch-over ticket', () => {
    expect(environment.dataGateway).toBe('mock');
  });
});
