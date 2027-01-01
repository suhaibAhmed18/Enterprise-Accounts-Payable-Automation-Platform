// Writes docs/third-party.md: every package that an installation contains, with its licence. Stops when one of them would not
// let us sell the product. Run it after adding or updating a package: node scripts/licenses.mjs
import { execSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
// Use, change and sell, as long as the notice stays. The LGPL one is a library that is used as it is and can be swapped.
const FINE = new Set(['MIT', 'MIT-0', 'ISC', '0BSD', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', 'BlueOak-1.0.0', 'OFL-1.1', 'PSF-2.0', 'CC-BY-4.0', 'Unlicense', '(MIT OR EUPL-1.1+)', '(MIT AND Zlib)', '(MIT OR CC0-1.0)', '(BSD-2-Clause OR MIT OR Apache-2.0)', 'Apache-2.0 AND LGPL-3.0-or-later', 'LGPL-3.0-or-later']);
const found = JSON.parse(execSync('pnpm licenses list --prod --json', { cwd: root, maxBuffer: 1e8 }).toString());
const all = Object.entries(found).flatMap(([licence, list]) => list.flatMap((p) => p.versions.map((version, i) => ({ name: p.name, version, licence, home: p.homepage ?? '', dir: p.paths[i] ?? p.paths[0] })))).filter((p) => !p.name.startsWith('@apex/')).sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
const bad = all.filter((p) => !FINE.has(p.licence));
if (bad.length) { console.error(`Look at these licences first:\n${bad.map((p) => `  ${p.name} ${p.version}: ${p.licence}`).join('\n')}`); process.exitCode = 1; }
// The notices of Apache packages have to go along.
const notices = all.flatMap((p) => { const file = existsSync(p.dir) && readdirSync(p.dir).find((f) => /^notice/i.test(f)); return file ? [`### ${p.name} ${p.version}\n\n\`\`\`\n${readFileSync(path.join(p.dir, file), 'utf8').trim()}\n\`\`\``] : []; });
writeFileSync(path.join(root, 'docs/third-party.md'), `# Third-party software

Made by \`scripts/licenses.mjs\`. The full text of each licence is in the package itself, inside the containers.

Besides these packages, an installation runs PostgreSQL (PostgreSQL License), Caddy (Apache-2.0), Node.js (MIT) and Debian, each as its own unchanged program. The virus scanner ClamAV (GPL-2.0) is optional and a separate program too.

| Package | Version | Licence |
| :--- | :--- | :--- |
${all.map((p) => `| ${p.home ? `[${p.name}](${p.home})` : p.name} | ${p.version} | ${p.licence} |`).join('\n')}
${notices.length ? `\n## Notices\n\n${notices.join('\n\n')}\n` : ''}`);
console.log(`${all.length} packages, ${notices.length} notices`);
