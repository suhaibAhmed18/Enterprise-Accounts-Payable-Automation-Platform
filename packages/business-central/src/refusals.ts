import { z } from 'zod';
import { BcError, type BcErrorCode, type LookAgain } from './errors.js';
import { readJson } from './sign-in.js';

/*
 * Business Central has few error codes of its own: almost everything that application code refuses arrives as
 * Application_DialogException. Requests therefore ask for US English, and the text decides.
 */

const errorAnswer = z.object({ error: z.object({ code: z.string().default(''), message: z.string().default('') }) });

interface Said {
  code: string;
  message: string;
  correlationId: string;
}

function read(text: string): Said | undefined {
  const answer = errorAnswer.safeParse(readJson(text));
  if (!answer.success) return undefined;
  const { code, message } = answer.data.error;
  const correlationId = /CorrelationId:\s*([0-9a-f-]+)/i.exec(message)?.[1] ?? '';
  return { code, message: message.replace(/\s*CorrelationId:.*$/is, '').trim(), correlationId };
}

interface Rule {
  when: RegExp;
  code: BcErrorCode;
  lookAgain?: LookAgain;
  say(said: string): string;
}

/** The invoice moved on while we were working on it. Not an error for the caller: posting looks again and goes on. */
const movedOn =
  /duplicate sequence number|dimension set line already exists|applied to a draft invoice only|invoice cannot be found|has been posted and can no longer be modified|No document with the specified ID exists|already changed the record/i;

const rules: Rule[] = [
  {
    when: movedOn,
    code: 'busy',
    lookAgain: 'overtaken',
    say: () => 'Somebody else is working on this invoice in Business Central. Try again in a moment.',
  },
  {
    when: /locked by another user|being updated in a transaction|deadlock/i,
    code: 'busy',
    lookAgain: 'overtaken',
    say: () => 'Business Central is busy with other bookings. Try again in a moment.',
  },
  {
    when: /^Purchase .*already exists/i,
    code: 'duplicate',
    say: (said) => `Business Central already has an invoice with this number from this vendor. It said: ${said}`,
  },
  {
    when: /allowed posting dates|closed (fiscal|accounting)|(fiscal year|accounting period).*closed/i,
    code: 'closed_period',
    say: () =>
      'The posting date is in a period that is closed in Business Central. Choose another posting date, or ask your accountant to open the period.',
  },
  {
    when: /Vendor .*is blocked/i,
    code: 'vendor_blocked',
    say: () => 'This vendor is blocked in Business Central. Remove the block there, then post the invoice again.',
  },
  {
    when: /G\/L Account|Account does not exist|Dimension/i,
    code: 'account',
    say: (said) => `Business Central does not accept an account or a cost center of this invoice. Choose another one, or correct it in Business Central. It said: ${said}`,
  },
  {
    when: /permissions? prevented|(do not|don't) have (the )?permission/i,
    code: 'no_access',
    say: (said) => `Apex AP is not allowed to do this in Business Central. Ask your administrator to check its permission sets. It said: ${said}`,
  },
  {
    when: /^The vendor cannot be found/i,
    code: 'not_found',
    say: () => 'Business Central does not know this vendor anymore. Refresh the vendor list and choose the vendor again.',
  },
];

const temporary = new Set([408, 429, 500, 502, 503, 504]);

/** Turns an error answer into words that say what to do. */
export function refusal(status: number, text: string, isWrite: boolean, waitMs?: number): BcError {
  const said = read(text);
  const details: Record<string, string> = { status: String(status) };
  if (said?.code) details['code'] = said.code;
  if (said?.message) details['said'] = said.message;
  if (said?.correlationId) details['correlationId'] = said.correlationId;
  const pause = waitMs === undefined ? {} : { waitMs };

  const rule = said && rules.find(({ when }) => when.test(said.message));
  if (rule) {
    return new BcError(rule.code, rule.say(said.message), { details, ...(rule.lookAgain ? { lookAgain: rule.lookAgain } : {}), ...pause });
  }
  // A 500 from the application itself is a decision. Only the other ones pass.
  if (temporary.has(status) && !(status === 500 && said?.code.startsWith('Application_'))) {
    return new BcError('busy', 'Business Central is busy at the moment. Apex AP tries again later.', {
      details,
      // Too many requests are turned away at the door. With the others, a write can have been done all the same.
      notTaken: status === 429,
      ...(isWrite && status !== 429 ? { lookAgain: 'unclear' } : {}),
      ...pause,
    });
  }
  if (status === 401 || said?.code.startsWith('Authentication_')) {
    return new BcError(
      'sign_in',
      'Business Central does not accept the sign-in of Apex AP. Check that the application is listed and enabled there on the page "Microsoft Entra applications".',
      { details },
    );
  }
  if (status === 403 || said?.code.startsWith('Authorization_')) {
    return new BcError('no_access', 'Apex AP is not allowed to do this in Business Central. Ask your administrator to check its permission sets.', { details });
  }
  // 412 is what the standard says for a stale If-Match, 409 is what Business Central documents.
  if (status === 409 || status === 412) {
    return new BcError('busy', 'Somebody else is working on this record in Business Central. Try again in a moment.', { details, lookAgain: 'overtaken' });
  }
  if (status === 404 || said?.code === 'Internal_CompanyNotFound') {
    return new BcError('not_found', `Business Central does not have what Apex AP asked for. Check the environment and the company.${said?.message ? ` It said: ${said.message}` : ''}`, { details });
  }
  return new BcError('rejected', `Business Central did not accept this. ${said?.message ? `It said: ${said.message}` : `It gave no reason (status ${status}).`}`, { details });
}
