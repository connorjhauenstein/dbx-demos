import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const COLOR = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(|\boklch\(/;
const DUBOIS_IMPORT = /from\s+['"]@databricks\/design-system/;

function walk(dir: string, visit: (file: string) => void) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, visit);
    else visit(p);
  }
}

/** Raw color literals outside theme/brands, and Du Bois imports inside data/, are errors. */
export function lintClient(appRoot: string): string[] {
  const problems: string[] = [];
  walk(join(appRoot, 'client', 'src'), (file) => {
    if (!/\.(tsx?|css)$/.test(file)) return;
    const rel = relative(appRoot, file).split(sep).join('/');
    const text = readFileSync(file, 'utf8');
    if (!rel.startsWith('client/src/theme/brands/')) {
      text.split('\n').forEach((line, i) => {
        if (COLOR.test(line)) problems.push(`${rel}:${i + 1}: raw color literal, use tokens`);
      });
    }
    if (rel.startsWith('client/src/data/') && DUBOIS_IMPORT.test(text)) {
      problems.push(`${rel}: data/ must not import @databricks/design-system`);
    }
  });
  return problems;
}
