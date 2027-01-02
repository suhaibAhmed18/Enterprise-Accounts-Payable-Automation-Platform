import pg from 'pg';
import type { Config } from '../core/config.js';
import { equal, nameOf, Vault } from '../core/crypto.js';
import { providerSecret } from '../modules/sso/provider.js';

/** Every secret in the database: its table, its columns, and what it is bound to. */
const SEALED: { table: string; columns: string[]; context: (row: Record<string, string>) => string; also?: string }[] = [
  { table: 'users', columns: ['codes_secret'], context: (r) => `codes ${r.id}` },
  { table: 'connections', columns: ['secret'], context: (r) => `connection ${r.id}` },
  { table: 'sign_in_providers', columns: ['secret'], context: (r) => providerSecret(r.id!) },
  { table: 'mailboxes', columns: ['secret'], context: (r) => `mailbox ${r.id}` },
  { table: 'suppliers', columns: ['tax_id'], context: (r) => `supplier-tax ${r.id}` },
  { table: 'bank_accounts', columns: ['routing', 'account'], context: (r) => `bank ${r.supplier_id}`, also: 'supplier_id' },
  { table: 'bank_changes', columns: ['routing', 'account'], context: (r) => `bank ${r.supplier_id}`, also: 'supplier_id' },
  { table: 'invoices', columns: ['bank_routing', 'bank_account'], context: (r) => `invoice-bank ${r.id}` },
  // Only the key of each file is sealed again. The files themselves stay as they are.
  { table: 'files', columns: ['key'], context: (r) => `file ${r.place}`, also: 'place' },
];
const BANK = { bank_accounts: 'mac', bank_changes: 'mac', invoices: 'bank_mac' } as Record<string, string>;

/**
 * Moves everything from MASTER_KEY_OLD to MASTER_KEY, in one step: either all of it is moved, or nothing. The program has to be
 * stopped, and afterwards the old key can be taken out.
 */
export async function rotate(config: Config, ownerUrl: string, say: (line: string) => void): Promise<void> {
  if (!config.MASTER_KEY_OLD) throw new Error('Set MASTER_KEY to the new key and MASTER_KEY_OLD to the one before.');
  if (config.MASTER_KEY_OLD === config.MASTER_KEY) throw new Error('Both keys are the same.');
  const vault = new Vault(config);
  const before = new Vault({ MASTER_KEY: config.MASTER_KEY_OLD });
  const db = new pg.Client({ connectionString: ownerUrl });
  await db.connect();
  try {
    await db.query('begin');
    await db.query('lock table app.users, app.connections, app.sign_in_providers, app.mailboxes, app.suppliers, app.bank_accounts, app.bank_changes, app.invoices, app.files, app.audit_marks in share row exclusive mode');
    // After an interruption nobody knows how far it came. When everything is moved, recovery codes that were made since then have to stay.
    let old = (await db.query<{ seq: string; hash: Buffer; signature: Buffer }>('select seq::text, hash, signature from app.audit_marks')).rows.some((m) => !equal(m.signature, vault.signAudit(Number(m.seq), m.hash)));
    for (const { table, columns } of SEALED) for (const c of columns) old ||= (await db.query(`select 1 from app.${table} where ${c} is not null and substring(${c} from 1 for 4) <> $1 limit 1`, [nameOf(config.MASTER_KEY)])).rowCount !== 0;
    if (!old) {
      await db.query('rollback');
      say('Everything uses the new key already. Nothing had to be changed.');
      return;
    }
    let moved = 0;
    for (const { table, columns, context, also } of SEALED) {
      for (let after = '00000000-0000-0000-0000-000000000000'; ; ) {
        const { rows } = await db.query<Record<string, never>>(`select id, ${[also, ...columns].filter(Boolean).join(', ')} from app.${table} where id > $1 and ${columns[0]} is not null order by id limit 500`, [after]);
        if (!rows.length) break;
        for (const row of rows as unknown as (Record<string, string> & Record<string, Buffer>)[]) {
          const plain = columns.map((c) => vault.open(row[c] as Buffer, context(row)));
          const set: [string, Buffer][] = columns.map((c, i) => [c, vault.seal(plain[i]!, context(row))]);
          if (BANK[table]) set.push([BANK[table], vault.mac(`${plain[0]} ${plain[1]}`, 'bank')]);
          if (table === 'suppliers') set.push(['tax_id_mac', vault.mac(plain[0]!, 'tax-id')]);
          await db.query(`update app.${table} set ${set.map(([c], i) => `${c} = $${i + 2}`).join(', ')} where id = $1`, [row.id, ...set.map(([, v]) => v)]);
          moved += 1;
        }
        after = (rows.at(-1) as unknown as { id: string }).id;
      }
    }
    // The daily marks are signed again, but only when the old signatures are right. Otherwise this would cover up a forgery.
    const { rows: marks } = await db.query<{ seq: string; hash: Buffer; signature: Buffer }>('select seq::text, hash, signature from app.audit_marks order by seq');
    const forged = marks.find((m) => !equal(m.signature, before.signAudit(Number(m.seq), m.hash)) && !equal(m.signature, vault.signAudit(Number(m.seq), m.hash)));
    if (forged) throw new Error(`The mark at entry ${forged.seq} of the audit trail does not fit the old key. Nothing was changed.`);
    await db.query('alter table app.audit_marks disable trigger marks_no_change');
    for (const m of marks) await db.query('update app.audit_marks set signature = $2 where seq = $1', [m.seq, vault.signAudit(Number(m.seq), m.hash)]);
    await db.query('alter table app.audit_marks enable trigger marks_no_change');
    // Recovery codes are kept as fingerprints, which nobody can turn back into codes.
    const codes = await db.query('delete from app.recovery_codes');
    // Somebody who is signing in at this moment starts again.
    await db.query('delete from app.sign_in_attempts');
    const people = (await db.query<{ n: string }>('select count(*) as n from app.users where codes_on_at is not null and active')).rows[0]!.n;
    await db.query("insert into app.audit_log (actor_kind, actor_name, action, entity, data) values ('system', 'Apex AP', 'settings.key_changed', 'settings', $1)", [JSON.stringify({ moved, marks: marks.length })]);
    await db.query('commit');
    say(`${moved} secrets and ${marks.length} audit marks now use the new key. You can take MASTER_KEY_OLD out of the settings once the last backup that you want to keep was made with the new key.`);
    if (codes.rowCount) say(`Recovery codes could not be moved. ${people} people who use sign-in codes should make new ones under their name.`);
  } catch (err) {
    await db.query('rollback').catch(() => {});
    throw err;
  } finally {
    await db.end();
  }
}
