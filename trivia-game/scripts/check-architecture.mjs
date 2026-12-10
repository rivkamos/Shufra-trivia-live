// Enforces the dependency rules from CLAUDE.md. Run: npm run lint:arch
import fs from 'node:fs';
import path from 'node:path';

const APP = path.resolve(import.meta.dirname, '../src/app');
const files = [];
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full);
    else if (e.name.endsWith('.ts')) files.push(full);
  }
};
walk(APP);

const rel = (p) => path.relative(APP, p).replace(/\\/g, '/');
const feature = (p) => p.match(/^features\/([^/]+)\//)?.[1];
const layer = (p) => p.match(/(?:^|\/)(domain|data|ui|testing)\//)?.[1];
const violations = [];

for (const file of files) {
  const from = rel(file);
  const isSpec = from.endsWith('.spec.ts');
  const src = fs.readFileSync(file, 'utf8');
  for (const [, spec] of src.matchAll(/(?:from|import\()\s*'([^']+)'/g)) {
    const fail = (rule) => violations.push(`${from}: imports '${spec}' (${rule})`);
    if (!spec.startsWith('.')) {
      if (layer(from) === 'domain' && !isSpec && spec.startsWith('@angular')) fail('domain must not use Angular');
      continue;
    }
    const to = rel(path.resolve(path.dirname(file), spec));
    if (feature(from) && feature(to) && feature(from) !== feature(to)) fail('a feature never imports another feature');
    if (from.startsWith('shared/') && to.startsWith('features/')) fail('shared must not depend on a feature');
    if (from.startsWith('core/') && (to.startsWith('features/') || to.startsWith('shared/')))
      fail('core must not depend on features or shared');
    if (layer(from) === 'domain' && !isSpec && ['data', 'ui'].includes(layer(to)))
      fail('domain must not import data or ui');
    if (layer(from) === 'data' && !isSpec && layer(to) === 'ui') fail('data must not import ui');
    if (!isSpec && layer(to) === 'testing' && layer(from) !== 'testing') fail('test doubles are for specs only');
  }
}

if (violations.length) {
  console.error(`Architecture violations (${violations.length}):\n  ` + violations.join('\n  '));
  process.exit(1);
}
console.log(`Architecture OK: ${files.length} files checked.`);
