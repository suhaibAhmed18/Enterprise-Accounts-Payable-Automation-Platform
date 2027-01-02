import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(import.meta.dirname, '../../..');
const files = ['apps/web/src', 'apps/api/src'].flatMap((dir) =>
  readdirSync(path.join(root, dir), { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.(ts|tsx|css)$/.test(f) && !/\.test\./.test(f))
    .map((f) => ({ name: `${dir}/${f.replaceAll('\\', '/')}`, text: readFileSync(path.join(root, dir, f), 'utf8') })),
);
const using = (what: RegExp) => files.filter((f) => what.test(f.text)).map((f) => f.name).sort();
const page = (name: string) => readFileSync(path.join(root, `apps/web/src/app/(legal)/${name}/page.tsx`), 'utf8');

// Whoever adds one of these has to say so on the page about cookies. Change that page first, and then the list here.
describe('the page about cookies', () => {
  it('names every cookie', () => {
    expect(using(/setCookie\(|document\.cookie\s*=/)).toEqual(['apps/api/src/modules/auth/sessions.ts', 'apps/api/src/modules/sso/sign-in.service.ts', 'apps/web/src/lib/look.ts']);
    for (const name of ["'__Host-apex'", "'__Host-apex-go-'", "'look'"]) expect(page('cookies')).toContain(name);
  });
  it('names everything else that stays in the browser', () => expect(using(/localStorage|sessionStorage|indexedDB|caches\.open|serviceWorker/)).toEqual(['apps/web/src/lib/draft.ts', 'apps/web/src/lib/recent.ts']));
  it('is right that nothing comes from another server', () => {
    const outside = files.filter((f) => f.name.startsWith('apps/web')).flatMap((f) => [...f.text.matchAll(/(?:src|href|action)=["'{`]+https?:[^"'`]+|url\(["']?https?:[^)]+|@import[^;]+https?:[^;]+|fetch\(["'`]https?:[^"'`]+/g)].map((m) => `${f.name}: ${m[0]}`));
    expect(outside).toEqual([]);
  });
});

it('the page about privacy says what the code does', () => {
  const tidy = files.find((f) => f.name === 'apps/api/src/worker.ts')!.text;
  const sessions = files.find((f) => f.name === 'apps/api/src/modules/auth/sessions.ts')!.text;
  for (const line of ["deleteFrom('mails').where('createdAt', '<', sql<Date>`now() - interval '90 days'`)", "deleteFrom('attempts').where('lastAt', '<', sql<Date>`now() - interval '2 days'`)", "set({ sender: null, subject: null }).where('receivedAt', '<', sql<Date>`now() - interval '90 days'`)", "deleteFrom('absences')"]) expect(tidy).toContain(line);
  // Invoices go only when somebody chose a time, people only when somebody presses the button, and the backup follows.
  expect(tidy).toContain('this.deleting.run()');
  expect(files.find((f) => f.name === 'apps/api/src/modules/org/deleting.ts')!.text).toContain('if (s.keepYears !== null && s.begun)');
  expect(files.find((f) => f.name === 'apps/api/src/modules/people/people.controller.ts')!.text).toContain('name: `Former colleague ');
  expect(files.find((f) => f.name === 'apps/api/src/ops/backup.ts')!.text).toContain('await pruneFiles(ownerUrl, dir, say)');
  expect(sessions).toContain('const DAYS = 7;');
  // What it says about encryption: accounts and tax IDs, pages, and backups.
  for (const [file, seal] of [['modules/suppliers/suppliers.service.ts', /taxId: this\.vault\.seal\(/], ['core/files.ts', /lockFile\(/], ['ops/backup.ts', /seal\(dump\.stdout/]] as const) expect(files.find((f) => f.name === `apps/api/src/${file}`)!.text).toMatch(seal);
  for (const words of ['after 12 hours without use, and after seven days at the latest', 'Address and subject for 90 days', 'Erased in the night after they are over']) expect(page('privacy')).toContain(words);
});

it.each(['privacy', 'terms', 'cookies'])('%s promises no certificate and has no dash, dot or arrow from a typewriter of a lawyer', (name) => {
  expect(page(name)).not.toMatch(/[\u2013\u2014\u00b7\u2022\u2190-\u21ff]/);
  expect(page(name)).not.toMatch(/\b(compliant|compliance|certified|guarantee[sd]?)\b/i);
});
