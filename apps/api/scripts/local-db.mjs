// A PostgreSQL of our own in .local, so that development never touches another database. Needs PostgreSQL 18 on the PATH.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '../../..');
const dir = path.join(root, '.local/postgres');
const PORT = process.env.LOCAL_DB_PORT ?? '55480';
const run = (cmd, args) => execFileSync(cmd, args, { stdio: ['ignore', 'ignore', 'inherit'] });
const running = () => spawnSync('pg_ctl', ['-D', dir, 'status'], { stdio: 'ignore' }).status === 0;
const sql = (text, db = 'postgres') => run('psql', ['-q', '-h', '127.0.0.1', '-p', PORT, '-U', 'postgres', '-d', db, '-v', 'ON_ERROR_STOP=1', '-c', text]);

if (process.argv[2] === 'stop') {
  if (running()) run('pg_ctl', ['-D', dir, '-m', 'fast', '-w', 'stop']);
  process.exit();
}
if (!existsSync(path.join(dir, 'PG_VERSION'))) {
  mkdirSync(path.dirname(dir), { recursive: true });
  run('initdb', ['-D', dir, '-U', 'postgres', '--auth=trust', '-E', 'UTF8', '--locale=C']);
}
if (!running()) {
  // Nothing here is worth keeping after a power cut, so it can be fast.
  // Hidden, because on Windows every connection would otherwise open a console window of its own, and they are never closed.
  spawnSync('pg_ctl', ['-D', dir, '-l', path.join(path.dirname(dir), 'postgres.log'), '-w', '-t', '60', '-o', `-p ${PORT} -c listen_addresses=127.0.0.1 -c fsync=off -c synchronous_commit=off -c full_page_writes=off -c max_connections=200`, 'start'], { stdio: 'ignore', windowsHide: true });
  if (!running()) throw new Error(`PostgreSQL did not start. See ${path.join(path.dirname(dir), 'postgres.log')}`);
}
sql(`do $$ begin
  if not exists (select from pg_roles where rolname = 'apex_owner') then create role apex_owner login createdb; end if;
  if not exists (select from pg_roles where rolname = 'apex_app') then create role apex_app login; end if;
end $$`);
const has = execFileSync('psql', ['-h', '127.0.0.1', '-p', PORT, '-U', 'postgres', '-tAc', "select 1 from pg_database where datname = 'apex'"]).toString().trim();
if (!has) sql('create database apex owner apex_owner');
const env = path.join(root, '.env');
if (!existsSync(env)) {
  const { randomBytes } = await import('node:crypto');
  writeFileSync(env, `NODE_ENV=development
APP_URL=http://localhost:4620
HOST=127.0.0.1
DATABASE_URL=postgres://apex_app@127.0.0.1:${PORT}/apex
DATABASE_OWNER_URL=postgres://apex_owner@127.0.0.1:${PORT}/apex
MASTER_KEY=${randomBytes(32).toString('base64')}
FILES_DIR=${path.join(root, '.local/files').replaceAll('\\', '/')}
`);
}
