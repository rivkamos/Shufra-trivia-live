import { execFileSync, spawn } from 'node:child_process';
import { rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createTestDatabase, type TestDatabase } from './support/test-database';

const ROOT = resolve(__dirname, '..');
// Inside the package, so that node_modules and package.json resolve as they do for dist/.
const OUT = join(ROOT, '.build-smoke');
const SERVER = join(OUT, 'trivia-server', 'src');

describe('built server', () => {
  let database: TestDatabase;

  beforeAll(async () => {
    database = await createTestDatabase();
    await rm(OUT, { recursive: true, force: true });
    const tsc = require.resolve('typescript/bin/tsc');
    execFileSync(process.execPath, [tsc, '-p', 'tsconfig.build.json', '--outDir', OUT], {
      cwd: ROOT,
      stdio: 'pipe',
    });
  });

  afterAll(async () => {
    await database.drop();
    await rm(OUT, { recursive: true, force: true });
  });

  it('can load the client domain code it was compiled with', () => {
    const script = `console.log(require(${JSON.stringify(join(SERVER, 'core', 'client-domain.js'))}).normalizePhone('0501234567'))`;

    const output = execFileSync(process.execPath, ['-e', script], { encoding: 'utf8' });

    expect(output.trim()).toBe('+972501234567');
  });

  it('starts and answers /health', async () => {
    const server = spawn(process.execPath, [join(SERVER, 'main.js')], {
      env: { ...process.env, DATABASE_URL: database.url, PORT: '0' },
    });
    try {
      const url = await new Promise<string>((done, fail) => {
        let output = '';
        const read = (chunk: Buffer): void => {
          output += chunk.toString();
          const match = /listening on port (\d+)/.exec(output);
          if (match) done(`http://127.0.0.1:${match[1]}`);
        };
        server.stdout.on('data', read);
        server.stderr.on('data', read);
        server.on('exit', () => fail(new Error(output)));
      });

      const response = await fetch(`${url}/health`);

      expect(response.status).toBe(200);
    } finally {
      const exited = new Promise((done) => server.once('exit', done));
      if (server.kill()) await exited;
    }
  });
});
