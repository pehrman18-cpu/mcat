// Writes a hash of the app's files into sw.js so phones pick up every change.
import fs from 'node:fs'; import {createHash} from 'node:crypto';
const dir = new URL('../', import.meta.url), sw = new URL('sw.js', dir);
export function stamp() {
  const src = fs.readFileSync(sw, 'utf8'), files = [...src.match(/SHELL = \[([^\]]+)\]/)[1].matchAll(/'([^']+)'/g)].map(m => m[1] === './' ? './index.html' : m[1]);
  const h = createHash('sha256'); for (const f of files) h.update(f).update(fs.readFileSync(new URL(f, dir)));
  return {src, next: src.replace(/VERSION = '[^']*'/, `VERSION = 'toll-${h.digest('hex').slice(0, 10)}'`)};
}
if (process.argv[1]?.endsWith('stamp.mjs')) { const s = stamp(); fs.writeFileSync(sw, s.next); console.log(s.next.match(/toll-\w+/g)[0]); }
