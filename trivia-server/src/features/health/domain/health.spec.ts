import { checkHealth } from './health';

describe('checkHealth', () => {
  it('is ok when the database answers', async () => {
    await expect(checkHealth({ ping: async () => undefined })).resolves.toEqual({
      status: 'ok',
      database: 'up',
    });
  });

  it('is an error when the database does not answer, without leaking the reason', async () => {
    const ping = async (): Promise<void> => {
      throw new Error('password authentication failed');
    };

    await expect(checkHealth({ ping })).resolves.toEqual({ status: 'error', database: 'down' });
  });
});
