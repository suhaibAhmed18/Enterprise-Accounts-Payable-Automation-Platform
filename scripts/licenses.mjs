// Writes docs/third-party.md, every package with its licence, and docs/third-party-licenses.txt, the full texts. Stops when one of
// them would not let us sell the product. Run it after adding or updating a package: node scripts/licenses.mjs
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
// Nearly every licence asks for its text to come along with each copy. The website is packed into few files and loses them, so they are all kept here.
const texts = new Map();
const without = [];
for (const p of all) {
  const file = existsSync(p.dir) && readdirSync(p.dir, { withFileTypes: true }).find((f) => f.isFile() && /^(licen[cs]e|copying)/i.test(f.name))?.name;
  if (!file) { without.push(`${p.name} ${p.version}: ${p.licence}`); continue; }
  const text = readFileSync(path.join(p.dir, file), 'utf8').replaceAll('\r\n', '\n').trim();
  texts.set(text, [...(texts.get(text) ?? []), `${p.name} ${p.version}`]);
}
const line = '='.repeat(100);
writeFileSync(path.join(root, 'docs/third-party-licenses.txt'), `The licences of the software by others that Apex AP contains. Made by scripts/licenses.mjs.\n\nThese packages name a licence but bring no text of their own:\n${without.map((t) => `  ${t}`).join('\n')}\n\n${[...texts].map(([text, names]) => `${line}\n${names.join('\n')}\n${line}\n\n${text}\n`).join('\n')}`);
writeFileSync(path.join(root, 'docs/third-party.md'), `# Third-party software

Made by \`scripts/licenses.mjs\`, on ${process.platform}. The full texts are in [third-party-licenses.txt](third-party-licenses.txt), and a copy is in the container of the website.

Packages for one operating system, such as those that end in \`win32-x64\`, are replaced by the ones for Linux when the product is built on a server. There, \`@img/sharp\` brings the library libvips (LGPL-3.0-or-later) as a package of its own. \`pdfjs-dist\` also brings four Liberation fonts under the GPL, which the container of the API leaves out.

Besides these packages, an installation runs PostgreSQL (PostgreSQL License), Caddy (Apache-2.0), Node.js (MIT) and Debian, each as its own unchanged program. The virus scanner ClamAV (GPL-2.0) is optional and a separate program too.

| Package | Version | Licence |
| :--- | :--- | :--- |
${all.map((p) => `| ${p.home ? `[${p.name}](${p.home})` : p.name} | ${p.version} | ${p.licence} |`).join('\n')}
${notices.length ? `\n## Notices\n\n${notices.join('\n\n')}\n` : ''}`);
console.log(`${all.length} packages, ${notices.length} notices`);
