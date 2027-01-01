// A mail server that knows just enough IMAP to be read by a real client.
import { createServer, type Socket } from 'node:net';
import type { AddressInfo } from 'node:net';

export interface TestMail { from: string; subject: string; id?: string; files?: { name: string; type: string; bytes: Buffer; inline?: boolean }[] }
export const rfc822 = (m: TestMail): Buffer => {
  const b = 'part-of-the-test';
  const lines = [`From: ${m.from}`, 'To: invoices@northfield.test', `Subject: ${m.subject}`, `Message-ID: <${m.id ?? m.subject.replace(/\W+/g, '-')}@supplier.test>`, 'Date: Mon, 04 Jan 2027 10:00:00 +0000', 'MIME-Version: 1.0', `Content-Type: multipart/mixed; boundary="${b}"`, '', `--${b}`, 'Content-Type: text/plain; charset=utf-8', '', 'Please find our invoice attached.'];
  for (const f of m.files ?? []) lines.push(`--${b}`, `Content-Type: ${f.type}; name="${f.name}"`, `Content-Disposition: ${f.inline ? 'inline' : 'attachment'}; filename="${f.name}"`, 'Content-Transfer-Encoding: base64', '', ...(f.bytes.toString('base64').match(/.{1,76}/g) ?? []));
  return Buffer.from([...lines, `--${b}--`, ''].join('\r\n'));
};

export async function startImap(user = 'invoices', password = 'post box 4711') {
  const box = { mails: [] as { uid: number; bytes: Buffer; seen: boolean }[], validity: 100, next: 1, logins: 0 };
  const sockets = new Set<Socket>();
  const server = createServer((socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket)).on('error', () => {});
    socket.write('* OK IMAP4rev1 ready\r\n');
    let rest = '';
    socket.on('data', (chunk) => {
      rest += chunk.toString('latin1');
      for (let end = rest.indexOf('\r\n'); end >= 0; end = rest.indexOf('\r\n')) { const line = rest.slice(0, end); rest = rest.slice(end + 2); answer(socket, line); }
    });
  });
  const answer = (socket: Socket, line: string) => {
    const [tag, ...words] = line.split(' ');
    const command = words.join(' ');
    const say = (...lines: (string | Buffer)[]) => { for (const l of lines) socket.write(l); };
    const ok = (note = 'done') => say(`${tag} OK ${note}\r\n`);
    const range = (text: string) => { const [a, z] = text.split(':'); const max = Math.max(0, ...box.mails.map((m) => m.uid)); const from = Number(a); const to = z === undefined ? from : z === '*' ? max : Number(z); return box.mails.filter((m) => m.uid >= Math.min(from, to) && m.uid <= Math.max(from, to)); };
    const fetch = (text: string, items: string) => {
      for (const m of range(text)) {
        const parts: (string | Buffer)[] = [`UID ${m.uid}`];
        if (/RFC822\.SIZE/i.test(items)) parts.push(` RFC822.SIZE ${m.bytes.length}`);
        if (/FLAGS/i.test(items)) parts.push(` FLAGS (${m.seen ? '\\Seen' : ''})`);
        if (/ENVELOPE/i.test(items)) {
          const head = m.bytes.toString().split('\r\n\r\n')[0]!;
          const get = (name: string) => new RegExp(`^${name}: (.*)$`, 'mi').exec(head)?.[1] ?? '';
          const [name, domain] = get('From').split('@');
          parts.push(` ENVELOPE ("${get('Date')}" "${get('Subject')}" ((NIL NIL "${name}" "${domain}")) NIL NIL NIL NIL NIL NIL "${get('Message-ID')}")`);
        }
        const body = /BODY(?:\.PEEK)?\[(.*?)\](?:<(\d+)\.(\d+)>)?/i.exec(items);
        if (body) { const from = Number(body[2] ?? 0); const slice = m.bytes.subarray(from, body[3] ? from + Number(body[3]) : undefined); parts.push(` BODY[${body[1]}]${body[2] ? `<${from}>` : ''} {${slice.length}}\r\n`, slice); }
        say(`* ${box.mails.indexOf(m) + 1} FETCH (`, ...parts, ')\r\n');
      }
      ok();
    };
    if (/^CAPABILITY/i.test(command)) { say('* CAPABILITY IMAP4rev1\r\n'); ok(); }
    else if (/^LOGIN/i.test(command)) { const said = [...command.matchAll(/"((?:[^"\\]|\\.)*)"|(\S+)/g)].slice(1).map((m) => m[1] ?? m[2]); box.logins += 1; if (said[0] === user && said[1] === password) ok('signed in'); else say(`${tag} NO [AUTHENTICATIONFAILED] wrong\r\n`); }
    else if (/^(LIST|LSUB)/i.test(command)) { if (/INBOX|\*|%/i.test(command)) say('* LIST (\\HasNoChildren) "/" "INBOX"\r\n'); ok(); }
    else if (/^(SELECT|EXAMINE)/i.test(command)) { if (!/INBOX/i.test(command)) { say(`${tag} NO there is no such folder\r\n`); return; } say('* FLAGS (\\Seen)\r\n', `* ${box.mails.length} EXISTS\r\n`, '* 0 RECENT\r\n', `* OK [UIDVALIDITY ${box.validity}] valid\r\n`, `* OK [UIDNEXT ${box.next}] next\r\n`); ok(/^SELECT/i.test(command) ? '[READ-WRITE] open' : '[READ-ONLY] open'); }
    else if (/^UID SEARCH/i.test(command)) { const r = /UID (\S+)$/i.exec(command)?.[1]; say(`* SEARCH ${(r ? range(r) : box.mails).map((m) => m.uid).join(' ')}\r\n`); ok(); }
    else if (/^UID FETCH/i.test(command)) { const [, , set, ...items] = command.split(' '); fetch(set!, items.join(' ')); }
    else if (/^UID STORE/i.test(command)) { for (const m of range(command.split(' ')[2]!)) m.seen = true; ok(); }
    else if (/^LOGOUT/i.test(command)) { say('* BYE\r\n'); ok(); socket.end(); }
    else ok();
  };
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return {
    box, user, password, port: (server.address() as AddressInfo).port,
    put(m: TestMail) { box.mails.push({ uid: box.next, bytes: rfc822(m), seen: false }); box.next += 1; },
    stop: () => new Promise<void>((r) => { for (const x of sockets) x.destroy(); server.close(() => r()); }),
  };
}
