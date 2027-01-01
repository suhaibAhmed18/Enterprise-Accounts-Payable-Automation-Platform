import { Inject, Injectable } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import type { Config } from './config.js';
import { Database } from './db.js';
import { CONFIG, LOG, type Log } from './tokens.js';

@Injectable()
export class Mailer {
  readonly #transport: Transporter | null;

  constructor(
    private readonly db: Database,
    @Inject(CONFIG) private readonly config: Config,
    @Inject(LOG) private readonly log: Log,
  ) {
    this.#transport = config.SMTP_URL ? createTransport(config.SMTP_URL, { connectionTimeout: 15_000, socketTimeout: 30_000 } as object) : null;
  }

  /** Called by the queue, which tries again later when it fails. */
  async send(mailId: string, lastTry: boolean): Promise<void> {
    const mail = await this.db.k.selectFrom('mails').selectAll().where('id', '=', mailId).where('state', '<>', 'sent').executeTakeFirst();
    if (!mail) return;
    try {
      // Without a mail server, which only happens in development, links can be read in the log.
      if (this.#transport) await this.#transport.sendMail({ from: this.config.MAIL_FROM, to: mail.toAddress, subject: mail.subject, text: mail.body, messageId: `<${mail.id}@${new URL(this.config.APP_URL).hostname}>`, headers: { 'Auto-Submitted': 'auto-generated' } });
      else this.log.info({ to: mail.toAddress, subject: mail.subject, body: mail.body }, 'mail (no SMTP_URL is set)');
      // The text holds links that open accounts. Once it is sent or given up, nobody needs it here.
      await this.db.k.updateTable('mails').set({ state: 'sent', sentAt: new Date(), error: null, body: '' }).where('id', '=', mailId).execute();
    } catch (err) {
      await this.db.k.updateTable('mails').set({ state: lastTry ? 'failed' : 'waiting', error: (err as Error).message.slice(0, 500), ...(lastTry ? { body: '' } : {}) }).where('id', '=', mailId).execute();
      throw err;
    }
  }
}
