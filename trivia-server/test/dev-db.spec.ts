import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const SCRIPT = resolve(__dirname, '../scripts/dev-db.mjs');

describe('npm run db:dev', () => {
  it('never prints a malformed DATABASE_URL, which holds the password', () => {
    const run = spawnSync(process.execPath, [SCRIPT], {
      env: { ...process.env, DATABASE_URL: 'postgres://user:s3cret-pass@local host:bad/db' },
      encoding: 'utf8',
      timeout: 20_000,
    });

    expect(run.status).toBe(1);
    expect(run.stderr).toContain('DATABASE_URL');
    expect(run.stdout + run.stderr).not.toContain('s3cret-pass');
  });
});
