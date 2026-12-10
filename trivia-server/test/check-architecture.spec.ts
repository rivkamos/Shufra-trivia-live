import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const SCRIPT = resolve(__dirname, '../scripts/check-architecture.mjs');

describe('npm run lint:arch', () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'trivia-arch-'));
  });
  afterEach(() => rm(root, { recursive: true, force: true }));

  async function check(file: string, source: string) {
    const path = join(root, 'src', file);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, source);
    return spawnSync(process.execPath, [SCRIPT, root], { encoding: 'utf8' });
  }

  it("rejects a feature's domain importing core/database", async () => {
    const run = await check(
      'features/games/domain/games.ts',
      "import type { Database } from '../../../core/database/database';\n",
    );

    expect(run.status).toBe(1);
    expect(run.stderr).toContain('domain must not use the framework or the database');
  });

  it("lets a feature's data layer import core/database", async () => {
    const run = await check(
      'features/games/data/pg-games.ts',
      "import type { Database } from '../../../core/database/database';\n",
    );

    expect(run.status).toBe(0);
  });
});
