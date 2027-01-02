import { parseArgs } from 'node:util';
import { email } from '@apex/shared';
import { pino } from 'pino';
import { buildApp } from './app.js';
import { SYSTEM } from './core/actor.js';
import { readConfig } from './core/config.js';
import { Jobs } from './core/jobs.js';
import { migrate, undo } from './core/migrate.js';
import { Work } from './core/work.js';
import { demo } from './demo/demo.js';
import { AuthService } from './modules/auth/auth.service.js';
import { backup, check, everyNight, prune, restore } from './ops/backup.js';
import { rotate } from './ops/rotate.js';

const HELP = `Commands:
  migrate                                    bring the database up to date
  migrate-undo --steps 1 --yes-delete-data   undo the newest change
  backup                                     make a backup in BACKUP_DIR now
  backup-check                               restore the newest backup into a database of its own, compare it, and throw it away
  backup-every-night                         run for ever: a backup at BACKUP_HOURS (UTC, like 7 or 7,19), and a check every Sunday
  restore [--from db-2027-01-02T020000]      bring a backup back into an empty database
  rotate-key                                 move all secrets from MASTER_KEY_OLD to MASTER_KEY, while the program is stopped
  demo                                       fill an empty installation with invented data to show the product
  create-admin --email you@company.com --name "Your Name"   add an administrator and print the link`;

const { positionals, values } = parseArgs({ allowPositionals: true, options: { email: { type: 'string' }, name: { type: 'string' }, steps: { type: 'string', default: '1' }, from: { type: 'string' }, 'yes-delete-data': { type: 'boolean' } } });
const say = (line: string) => console.log(line);
const ownerUrl = () => {
  const url = process.env.DATABASE_OWNER_URL;
  if (!url) throw new Error('Set DATABASE_OWNER_URL to the login that owns the database.');
  return url;
};

const backupDir = () => {
  const dir = process.env.BACKUP_DIR;
  if (!dir) throw new Error('Set BACKUP_DIR to the folder for backups. Best is a disk of another computer.');
  return dir;
};
const hoursOf = (t: string) => {
  const hours = t.split(',').map(Number);
  if (!hours.every((h) => Number.isInteger(h) && h >= 0 && h < 24)) throw new Error('BACKUP_HOURS takes hours from 0 to 23, like 7 or 7,19.');
  return hours;
};
const log = pino({ level: process.env.LOG_LEVEL ?? 'info', base: { role: 'backup' } });

async function createAdmin() {
  const address = email.parse(values.email ?? '');
  const name = values.name?.trim();
  if (!name) throw new Error('Add --name "Your Name".');
  const app = await buildApp(readConfig(), pino({ level: 'warn' }));
  await app.init();
  await app.get(Jobs).start(false);
  const link = await app.get(Work).run(SYSTEM, async (ctx) => {
    const there = await ctx.trx.selectFrom('users').select(['id', 'passwordHash']).where('email', '=', address).executeTakeFirst();
    if (there?.passwordHash) throw new Error('Somebody with this address has joined already. Use "Forgot password" on the sign-in page.');
    const { id } = there ?? (await ctx.trx.insertInto('users').values({ name, email: address }).returning('id').executeTakeFirstOrThrow());
    await ctx.trx.insertInto('grants').values({ userId: id, role: 'admin', companyId: null }).onConflict((c) => c.doNothing()).execute();
    ctx.audit({ action: 'person.added', entity: 'person', entityId: id, label: name, data: { grants: ['admin all'], from: 'command line' } });
    return app.get(AuthService).invite(ctx, { id, email: address, name });
  });
  await app.close();
  say(`\nOpen this link within seven days to choose the password:\n\n  ${link}\n`);
}

try {
  switch (positionals[0]) {
    case 'migrate': say(`${await migrate(ownerUrl(), say)} changes applied, the database is up to date`); break;
    case 'migrate-undo':
      if (!values['yes-delete-data']) throw new Error('This deletes the data in the tables that the change added. Make a backup, then add --yes-delete-data.');
      await undo(ownerUrl(), Number(values.steps), say);
      break;
    case 'create-admin': await createAdmin(); break;
    case 'backup': await backup(readConfig(), ownerUrl(), backupDir(), log, say); await prune(ownerUrl(), backupDir(), say); break;
    case 'backup-check': await check(readConfig(), ownerUrl(), backupDir(), say); break;
    case 'backup-every-night': {
      const stop = new AbortController();
      for (const s of ['SIGTERM', 'SIGINT'] as const) process.on(s, () => stop.abort());
      await everyNight(readConfig(), ownerUrl(), backupDir(), hoursOf(process.env.BACKUP_HOURS ?? '7'), log, stop.signal);
      break;
    }
    case 'restore': await restore(readConfig(), ownerUrl(), backupDir(), values.from, log, say); break;
    case 'rotate-key': await rotate(readConfig(), ownerUrl(), say); break;
    case 'demo': {
      const app = await buildApp(readConfig(), pino({ level: 'warn' }));
      await app.init();
      await app.get(Jobs).start(false);
      await demo(app, say).finally(() => app.close());
      break;
    }
    default: say(HELP); process.exitCode = positionals[0] ? 1 : 0;
  }
} catch (err) {
  console.error((err as Error).message);
  process.exitCode = 1;
}
