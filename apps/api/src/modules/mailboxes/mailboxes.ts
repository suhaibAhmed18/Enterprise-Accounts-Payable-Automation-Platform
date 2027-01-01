import { Body, Controller, Delete, Get, HttpCode, Inject, Injectable, Param, Post, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { id as uuid, text } from '@apex/shared';
import { z } from 'zod';
import { Access, Who } from '../../core/access.js';
import { type Actor, SYSTEM } from '../../core/actor.js';
import { Vault } from '../../core/crypto.js';
import { typeOf } from '../../core/files.js';
import { notFound, wrong } from '../../core/problem.js';
import { Reach } from '../../core/reach.js';
import { LOG, type Log } from '../../core/tokens.js';
import { Work } from '../../core/work.js';
import { InvoicesService } from '../invoices/invoices.service.js';
import { type Mail, type MailboxSettings, MailSource } from './source.js';

const MailboxBody = z
  .object({
    name: text('a name', 80),
    companyId: uuid,
    host: z.string().trim().toLowerCase().regex(/^[a-z0-9.-]+$/, 'Enter the name of the mail server, like outlook.office365.com.'),
    port: z.number().int().min(1).max(65535).default(993),
    username: text('the user name'),
    signIn: z.enum(['password', 'microsoft']),
    tenantId: z.string().trim().max(100).nullish().transform((v) => v || undefined),
    clientId: z.string().trim().max(100).nullish().transform((v) => v || undefined),
    /** Left out when it stays as it is. */
    secret: z.string().min(1).max(500).optional(),
    folder: text('the folder').default('INBOX'),
    active: z.boolean().default(true),
  })
  .refine((v) => v.signIn === 'password' || (v.tenantId && v.clientId), { path: ['clientId'], message: 'Enter the tenant ID and the client ID.' });
type Row = { id: string; companyId: string; host: string; port: number; username: string; signIn: string; settings: unknown; secret: Buffer; folder: string; uidValidity: number | null; lastUid: number };

/** Invoices that suppliers send by email. Every attachment that can be an invoice becomes one. */
@Injectable()
export class MailboxesService {
  constructor(
    private readonly work: Work,
    private readonly vault: Vault,
    private readonly reach: Reach,
    private readonly source: MailSource,
    private readonly invoices: InvoicesService,
    @Inject(LOG) private readonly log: Log,
  ) {}

  private settings(m: Row): MailboxSettings {
    return { host: m.host, port: m.port, username: m.username, folder: m.folder, signIn: m.signIn as 'password', secret: this.vault.open(m.secret, `mailbox ${m.id}`), ...(m.settings as object) };
  }
  async list(who: Actor) {
    const mine = who.companies('erp.view');
    const k = this.work.read;
    const rows = await k.selectFrom('mailboxes as m').innerJoin('companies as c', 'c.id', 'm.companyId').select(['m.id', 'm.name', 'm.companyId', 'c.name as companyName', 'm.host', 'm.port', 'm.username', 'm.signIn', 'm.settings', 'm.folder', 'm.active', 'm.checkedAt', 'm.problem']).orderBy('m.name').execute();
    const last = rows.length ? await k.selectFrom('messages').select(['id', 'mailboxId', 'sender', 'subject', 'receivedAt', 'state', 'note']).where('mailboxId', 'in', rows.map((r) => r.id)).orderBy('receivedAt', 'desc').limit(50).execute() : [];
    const seen = rows.filter((r) => mine === 'all' || mine.includes(r.companyId));
    return { mailboxes: seen, messages: last.filter((m) => seen.some((r) => r.id === m.mailboxId)) };
  }
  async save(who: Actor, id: string | null, body: z.output<typeof MailboxBody>) {
    who.see('erp.edit', body.companyId, 'This company');
    await this.reach.host(body.host, 'host');
    const { secret, tenantId, clientId, ...rest } = body;
    return this.work.run(who, async (ctx) => {
      const before = id ? await ctx.trx.selectFrom('mailboxes').selectAll().where('id', '=', id).forUpdate().executeTakeFirst() : undefined;
      if (id && !before) throw notFound('This mailbox');
      if (before) who.see('erp.edit', before.companyId, 'This mailbox');
      // The password goes only to the server it was entered for.
      if (!secret && (!before || before.host !== body.host || before.port !== body.port || before.username !== body.username || before.signIn !== body.signIn || (before.settings as { tenantId?: string }).tenantId !== tenantId)) throw wrong('secret', 'Enter the password.');
      const other = before && (before.host !== body.host || before.username !== body.username || before.folder !== body.folder);
      const values = { ...rest, settings: JSON.stringify({ tenantId, clientId }), problem: null, ...(other ? { uidValidity: null, lastUid: 0 } : {}) };
      const row = before ? await ctx.trx.updateTable('mailboxes').set(values).where('id', '=', before.id).returning('id').executeTakeFirstOrThrow() : await ctx.trx.insertInto('mailboxes').values({ ...values, secret: Buffer.alloc(0) }).returning('id').executeTakeFirstOrThrow();
      if (secret) await ctx.trx.updateTable('mailboxes').set({ secret: this.vault.seal(secret, `mailbox ${row.id}`) }).where('id', '=', row.id).execute();
      ctx.audit({ action: before ? 'mailbox.changed' : 'mailbox.added', entity: 'mailbox', entityId: row.id, companyId: body.companyId, label: body.name, data: { ...rest, newSecret: Boolean(secret) } });
      return row;
    });
  }
  async remove(who: Actor, id: string) {
    await this.work.run(who, async (ctx) => {
      const m = await ctx.trx.selectFrom('mailboxes').select(['name', 'companyId']).where('id', '=', id).executeTakeFirst();
      if (!m) throw notFound('This mailbox');
      who.see('erp.edit', m.companyId, 'This mailbox');
      await ctx.trx.deleteFrom('mailboxes').where('id', '=', id).execute();
      ctx.audit({ action: 'mailbox.removed', entity: 'mailbox', entityId: id, companyId: m.companyId, label: m.name });
    });
  }
  async test(who: Actor, id: string) {
    const m = await this.work.read.selectFrom('mailboxes').selectAll().where('id', '=', id).executeTakeFirst();
    if (!m) throw notFound('This mailbox');
    who.see('erp.edit', m.companyId, 'This mailbox');
    return this.source.test(this.settings(m));
  }

  /** Every few minutes, by the worker. One mailbox that is broken does not stop the others. */
  async collect(): Promise<void> {
    for (const m of await this.work.read.selectFrom('mailboxes').selectAll().where('active', '=', true).execute()) {
      try {
        for await (const { validity, mail } of this.source.read(this.settings(m), { validity: m.uidValidity === null ? null : Number(m.uidValidity), uid: Number(m.lastUid) })) await this.take(m, validity, mail);
        await this.work.read.updateTable('mailboxes').set({ checkedAt: new Date(), problem: null }).where('id', '=', m.id).execute();
      } catch (err) {
        const problem = (err as { code?: string }).code === 'mailbox' ? (err as Error).message : 'The mailbox could not be read. It is tried again by itself.';
        this.log.warn({ mailbox: m.id, err: (err as Error).message }, 'could not read a mailbox');
        await this.work.read.updateTable('mailboxes').set({ checkedAt: new Date(), problem }).where('id', '=', m.id).execute();
      }
    }
  }

  /** The mail and its place in the folder are written down in one step with the invoices, so nothing is lost and nothing comes twice. */
  private async take(m: Row, validity: number, mail: Mail): Promise<void> {
    const files = mail.files.filter((f) => {
      const type = typeOf(f.bytes);
      // Logos and signatures are small pictures inside the text. An invoice is not.
      return type !== null && !(type !== 'application/pdf' && (f.inline || f.bytes.length < 25_000));
    });
    await this.work.run(SYSTEM, async (ctx) => {
      const note: string[] = [];
      const row = await ctx.trx.insertInto('messages').values({ mailboxId: m.id, messageKey: mail.key.slice(0, 500), sender: mail.from?.slice(0, 300) ?? null, subject: mail.subject?.slice(0, 300).toWellFormed() ?? null, state: mail.problem ? 'refused' : files.length ? 'added' : 'nothing', note: mail.problem ?? (files.length ? null : mail.files.length ? 'No attachment was a PDF or a scan.' : 'No attachment.') }).onConflict((o) => o.doNothing()).returning('id').executeTakeFirst();
      if (row) {
        let added = 0;
        for (const f of files.slice(0, 50)) {
          try {
            await this.invoices.add(ctx, { name: f.name, bytes: f.bytes }, { companyId: m.companyId, source: 'email', messageId: row.id, sender: mail.from });
            added += 1;
          } catch (err) {
            // The scanner being away is no reason to lose an invoice: the whole mail is tried again later.
            if ((err as { code?: string }).code !== 'file') throw err;
            note.push((err as Error).message);
          }
        }
        if (note.length) await ctx.trx.updateTable('messages').set({ state: added ? 'added' : 'refused', note: note.join(' ') }).where('id', '=', row.id).execute();
      }
      await ctx.trx.updateTable('mailboxes').set({ uidValidity: validity, lastUid: mail.uid }).where('id', '=', m.id).execute();
    });
  }
}

@ApiTags('Connections')
@Controller('mailboxes')
export class MailboxesController {
  constructor(private readonly mailboxes: MailboxesService) {}

  @Get() @Access('erp.view') list(@Who() who: Actor) {
    return this.mailboxes.list(who);
  }
  @Post() @Access('erp.edit', { fresh: true }) add(@Who() who: Actor, @Body({ schema: MailboxBody }) body: z.output<typeof MailboxBody>) {
    return this.mailboxes.save(who, null, body);
  }
  @Put(':id') @Access('erp.edit', { fresh: true }) change(@Who() who: Actor, @Param('id', { schema: uuid }) id: string, @Body({ schema: MailboxBody }) body: z.output<typeof MailboxBody>) {
    return this.mailboxes.save(who, id, body);
  }
  @Delete(':id') @HttpCode(204) @Access('erp.edit', { fresh: true }) async remove(@Who() who: Actor, @Param('id', { schema: uuid }) id: string) {
    await this.mailboxes.remove(who, id);
  }
  @Post(':id/test') @HttpCode(200) @Access('erp.edit') test(@Who() who: Actor, @Param('id', { schema: uuid }) id: string) {
    return this.mailboxes.test(who, id);
  }
}
