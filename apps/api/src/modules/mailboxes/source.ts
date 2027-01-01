import { Injectable } from '@nestjs/common';
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import { keepable } from '../../core/files.js';
import { Problem } from '../../core/problem.js';
import { Reach } from '../../core/reach.js';

export interface MailboxSettings {
  host: string;
  port: number;
  username: string;
  folder: string;
  signIn: 'password' | 'microsoft';
  /** The password, or the client secret of the app in Microsoft Entra. */
  secret: string;
  tenantId?: string;
  clientId?: string;
}
export interface Mail {
  uid: number;
  key: string;
  from: string | null;
  subject: string | null;
  files: { name: string; type: string; bytes: Buffer; inline: boolean }[];
  /** Why nobody can know what is in it. */
  problem?: string;
}
const MAX_MESSAGE = 60 * 1024 * 1024;
const text = (t: string | null | undefined) => (t === null || t === undefined ? null : keepable(t));
async function whole(content: AsyncIterable<Buffer>): Promise<Buffer> {
  const parts: Buffer[] = [];
  for await (const p of content) parts.push(p);
  return Buffer.concat(parts);
}

/** Reads a mailbox over IMAP. Separate from what is done with the mails, so that both can be tested. */
@Injectable()
export class MailSource {
  /** Passwords never travel in the open. Only the tests switch this off, for a server inside the same process. */
  protected encrypted = true;

  constructor(private readonly reach: Reach) {}

  private async token(s: MailboxSettings): Promise<string> {
    const res = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(s.tenantId ?? '')}/oauth2/v2.0/token`, {
      method: 'POST',
      body: new URLSearchParams({ grant_type: 'client_credentials', client_id: s.clientId ?? '', client_secret: s.secret, scope: 'https://outlook.office365.com/.default' }),
      signal: AbortSignal.timeout(20_000),
      redirect: 'error',
    });
    const body = (await res.json().catch(() => ({}))) as { access_token?: string };
    if (!body.access_token) throw new Problem(502, 'mailbox', 'Microsoft refused the sign-in. Check the tenant ID, the client ID and the client secret.');
    return body.access_token;
  }

  private async open(s: MailboxSettings): Promise<ImapFlow> {
    const auth = s.signIn === 'microsoft' ? { user: s.username, accessToken: await this.token(s) } : { user: s.username, pass: s.secret };
    const client = new ImapFlow({ host: s.host, port: s.port, secure: this.encrypted && s.port === 993, doSTARTTLS: !this.encrypted ? false : s.port === 993 ? undefined : true, auth, tls: { lookup: this.reach.lookup }, logger: false, connectionTimeout: 20_000, socketTimeout: 120_000 } as never);
    client.on('error', () => {});
    try {
      await client.connect();
    } catch (err) {
      const e = err as { authenticationFailed?: boolean };
      throw new Problem(502, 'mailbox', e.authenticationFailed ? 'The mail server refused the sign-in. Check the user name and the password.' : `The mail server ${s.host} does not answer on port ${s.port}.`);
    }
    return client;
  }

  /** Signs in and counts, as a test. */
  async test(s: MailboxSettings): Promise<{ messages: number }> {
    const client = await this.open(s);
    try {
      const box = await client.mailboxOpen(s.folder, { readOnly: true }).catch(() => { throw new Problem(502, 'mailbox', `There is no folder "${s.folder}".`); });
      return { messages: box.exists };
    } finally {
      await client.logout().catch(() => client.close());
    }
  }

  /** Every mail after the last one. The caller says when one is dealt with, so that a crash loses nothing. */
  async *read(s: MailboxSettings, since: { validity: number | null; uid: number }): AsyncGenerator<{ validity: number; mail: Mail }> {
    const client = await this.open(s);
    try {
      const box = await client.mailboxOpen(s.folder).catch(() => { throw new Problem(502, 'mailbox', `There is no folder "${s.folder}".`); });
      const validity = Number(box.uidValidity);
      const after = since.validity === validity ? since.uid : 0;
      const uids = ((await client.search({ uid: `${after + 1}:*` }, { uid: true })) || []).filter((u) => u > after).sort((a, b) => a - b);
      for (const uid of uids) {
        const head = await client.fetchOne(String(uid), { size: true, envelope: true }, { uid: true });
        if (!head) continue;
        const from = text(head.envelope?.from?.[0]?.address);
        const key = text(head.envelope?.messageId) ?? `${validity} ${uid}`;
        const unread = { uid, key, from, subject: text(head.envelope?.subject), files: [] };
        if ((head.size ?? 0) > MAX_MESSAGE) { yield { validity, mail: { ...unread, problem: 'This email is larger than 60 MB. Open it in the mailbox.' } }; continue; }
        const { content } = await client.download(String(uid), undefined, { uid: true });
        // Somebody deleted it in the meantime.
        if (!content) continue;
        // First all of it, so that what goes wrong afterwards is the fault of the mail and not of the connection. Anybody can send a mail
        // that is built to break programs, and it must not stop the ones behind it.
        const bytes = await whole(content);
        const mail = await simpleParser(bytes, { skipHtmlToText: true, skipTextToHtml: true, skipImageLinks: true }).catch(() => null);
        if (!mail) { yield { validity, mail: { ...unread, problem: 'This email is built in a way that could not be read. Open it in the mailbox.' } }; continue; }
        yield {
          validity,
          mail: { uid, key, from, subject: text(mail.subject), files: mail.attachments.map((a) => ({ name: a.filename ?? 'attachment', type: a.contentType, bytes: a.content, inline: Boolean(a.related) || a.contentDisposition === 'inline' })) },
        };
        await client.messageFlagsAdd(String(uid), ['\\Seen'], { uid: true }).catch(() => {});
      }
    } finally {
      await client.logout().catch(() => client.close());
    }
  }
}
