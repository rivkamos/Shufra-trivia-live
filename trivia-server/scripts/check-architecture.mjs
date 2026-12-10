// Enforces the dependency rules (README, "Layout"). Run: npm run lint:arch
import fs from 'node:fs';
import path from 'node:path';

// The argument is for this script's own tests.
const ROOT = path.resolve(process.argv[2] ?? path.join(import.meta.dirname, '..'));
const SRC = path.join(ROOT, 'src');
const CLIENT_DOMAIN = path.resolve(ROOT, '../trivia-game/src/app/core/domain');
const SEAM = 'core/client-domain.ts';

const posix = (p) => p.replace(/\\/g, '/');
const inside = (dir, file) => !path.relative(dir, file).startsWith('..');
const feature = (p) => p.match(/^features\/([^/]+)\//)?.[1];
const layer = (p) => p.match(/(?:^|\/)(domain|data|api)\//)?.[1];

const files = fs
  .readdirSync(SRC, { recursive: true })
  .map((f) => posix(String(f)))
  .filter((f) => f.endsWith('.ts'));
const violations = [];

for (const from of files) {
  const isSpec = from.endsWith('.spec.ts');
  const source = fs.readFileSync(path.join(SRC, from), 'utf8');
  for (const [, spec] of source.matchAll(/(?:from|import\(|^import)\s*'([^']+)'/gm)) {
    const fail = (rule) => violations.push(`${from}: imports '${spec}' (${rule})`);
    if (!spec.startsWith('.')) {
      if (!isSpec && layer(from) === 'domain' && /^(@nestjs\/|pg$)/.test(spec))
        fail('domain must not use the framework or the database');
      continue;
    }
    const target = path.resolve(SRC, path.dirname(from), spec);
    if (!inside(SRC, target)) {
      if (from === SEAM && inside(CLIENT_DOMAIN, target)) continue;
      if (!(isSpec && inside(path.join(ROOT, 'test'), target)))
        fail(`leaves src/; client code is imported through ${SEAM} only`);
      continue;
    }
    const to = posix(path.relative(SRC, target));
    if (feature(from) && feature(to) && feature(from) !== feature(to))
      fail('a feature never imports another feature');
    if (from.startsWith('core/') && to.startsWith('features/'))
      fail('core must not depend on features');
    if (isSpec) continue;
    if (feature(from) && layer(from) === 'domain' && to.startsWith('core/database/'))
      fail('domain must not use the framework or the database');
    if (layer(from) === 'domain' && ['data', 'api'].includes(layer(to)))
      fail('domain must not import data or api');
    if (layer(from) === 'data' && layer(to) === 'api') fail('data must not import api');
    if (layer(from) === 'api' && layer(to) === 'data') fail('api reaches data through domain');
  }
}

if (violations.length) {
  console.error(`Architecture violations (${violations.length}):\n  ` + violations.join('\n  '));
  process.exit(1);
}
console.log(`Architecture OK: ${files.length} files checked.`);
