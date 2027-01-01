// Lists every blank that the seller still has to fill in: who sells Apex AP, and the drafts in docs/legal. Ends with an error while one
// is left, so that it can also stand in a script: node scripts/ready-to-sell.mjs
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const drafts = readdirSync(path.join(root, 'docs/legal')).filter((f) => f.endsWith('.md')).sort().map((f) => `docs/legal/${f}`);
/** A blank is "[Your company name]". Followed by an address in round brackets, it is a link. */
const BLANK = /\[[A-Z][^[\]\n]+\](?!\()/g;

let left = 0;
for (const file of ['packages/shared/src/vendor.ts', ...drafts]) {
  const found = new Map();
  readFileSync(path.join(root, file), 'utf8').split('\n').forEach((line, i) => {
    for (const [blank] of line.matchAll(BLANK)) found.set(blank, [...(found.get(blank) ?? []), i + 1]);
  });
  if (!found.size) continue;
  left += found.size;
  console.log(`\n${file}`);
  for (const [blank, lines] of found) console.log(`  ${blank}  line ${lines.join(', ')}`);
}
const unread = drafts.filter((f) => /^This is a draft\./m.test(readFileSync(path.join(root, f), 'utf8')));
if (unread.length) console.log(`\nStill marked as a draft that no lawyer has read:\n${unread.map((f) => `  ${f}`).join('\n')}`);
if (left || unread.length) {
  console.log(`\n${left} blanks are left. Write the details of your company into packages/shared/src/vendor.ts first, and the same words into the drafts. Take out the line about the draft when a lawyer has agreed to the text. What else has to be decided stands in docs/legal/risks.md.`);
  process.exitCode = 1;
} else console.log('Nothing is left to fill in.');
