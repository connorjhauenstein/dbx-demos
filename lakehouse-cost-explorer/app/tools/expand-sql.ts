import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export type Loader = (name: string) => string;

const INCLUDE = /^[ \t]*--[ \t]*@include[ \t]+([a-z0-9_]+)[ \t]*$/gm;
const PARAM = /^[ \t]*--[ \t]*@param[ \t]+([a-z0-9_]+)[ \t]+([A-Za-z]+)([ \t]*=[^\n]*)?[ \t]*\n?/gm;
const MACRO = /\{\{([a-z0-9_]+)[ \t]+([^}]+?)\}\}/g;

export const fileLoader = (dir: string): Loader => (name) => readFileSync(join(dir, `${name}.sql`), 'utf8');

type Param = { type: string; line: string };

/** Inline `-- @include` partials and `{{macro arg}}` expressions; hoist deduped `-- @param` lines to the top. */
export function expandSql(source: string, load: Loader, banner?: string): string {
  const params = new Map<string, Param>();
  const body = expandBody(source, load, params, []).replace(/\n{3,}/g, '\n\n').trim();
  const header = [...params.values()].map((p) => p.line);
  if (banner) header.push(banner);
  return (header.length ? `${header.join('\n')}\n` : '') + `${body}\n`;
}

function expandBody(src: string, load: Loader, params: Map<string, Param>, stack: string[]): string {
  const visit = (name: string) => {
    if (stack.includes(name)) throw new Error(`include cycle: ${[...stack, name].join(' -> ')}`);
    return expandBody(load(name), load, params, [...stack, name]).trim();
  };
  const included = src.replace(INCLUDE, (_m, name: string) => visit(name));
  const macroed = included.replace(MACRO, (_m, name: string, arg: string) => {
    const body = visit(`m_${name}`);
    // `{{name a, b}}` splits at the first comma into $1 and $2, but only for macros that use $2.
    const comma = arg.indexOf(',');
    const [a1, a2] = body.includes('$2') && comma >= 0 ? [arg.slice(0, comma), arg.slice(comma + 1)] : [arg, ''];
    return body.replaceAll('$1', () => a1.trim()).replaceAll('$2', () => a2.trim());
  });
  return macroed.replace(PARAM, (_m, name: string, rawType: string, sample?: string) => {
    const type = rawType.toUpperCase();
    const prev = params.get(name);
    if (prev && prev.type !== type) throw new Error(`param ${name} declared as ${prev.type} and ${type}`);
    if (!prev || (sample && !prev.line.includes('='))) {
      params.set(name, { type, line: `-- @param ${name} ${type}${sample ? ` = ${sample.replace(/^[ \t]*=[ \t]*/, '').trim()}` : ''}` });
    }
    return '';
  });
}
