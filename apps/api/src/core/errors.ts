import { randomUUID } from 'node:crypto';
import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, Inject } from '@nestjs/common';
import type { StandardSchemaV1 } from '@standard-schema/spec';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { pino } from 'pino';
import { invalid, Problem } from './problem.js';
import { LOG, type Log } from './tokens.js';

/** The first message for each field, as "grants.0.role". */
export function fromIssues(issues: readonly StandardSchemaV1.Issue[]): Problem {
  const fields: Record<string, string> = {};
  for (const issue of issues) {
    const path = (issue.path ?? []).map((p) => String(typeof p === 'object' ? p.key : p)).join('.') || 'form';
    fields[path] ??= issue.message;
  }
  return invalid(Object.values(fields)[0] ?? 'Check what you entered.', fields);
}

/** Mail servers name the address that they refused. */
const noAddress = (text: string) => text.replace(/[\w.+-]+@[a-z\d-]+(\.[a-z\d-]+)*\.[a-z]{2,}/gi, '[address]');
/** PostgreSQL shows the whole row that it refused, with names and amounts. That does not belong in a log, and no email address does. */
export function forLog(err: unknown): unknown {
  if (!(err instanceof Error)) return typeof err === 'string' ? noAddress(err) : err;
  const { detail: _, where: __, ...rest } = pino.stdSerializers.err(err) as unknown as Record<string, unknown>;
  return Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, typeof v === 'string' ? noAddress(v) : v]));
}

const KNOWN: Record<number, string> = {
  400: 'This request could not be understood.',
  404: 'This page does not exist.',
  413: 'This is too large.',
  415: 'This kind of content is not accepted.',
  429: 'Too many requests. Wait a moment and try again.',
};

@Catch()
export class ErrorFilter implements ExceptionFilter {
  constructor(@Inject(LOG) private readonly log: Log) {}

  catch(err: unknown, host: ArgumentsHost) {
    const reply = host.switchToHttp().getResponse<FastifyReply>();
    const req = host.switchToHttp().getRequest<FastifyRequest>();
    if (reply.sent) return;
    if (err instanceof Problem) {
      if (err.retryAfter) void reply.header('retry-after', err.retryAfter);
      void reply.status(err.status).send({ error: { code: err.code, message: err.message, fields: err.fields } });
      return;
    }
    const status = err instanceof HttpException ? err.getStatus() : Number((err as { statusCode?: number })?.statusCode ?? 500);
    if (status < 500) {
      void reply.status(status).send({ error: { code: status === 404 ? 'not_found' : 'refused', message: KNOWN[status] ?? 'This is not possible.' } });
      return;
    }
    // The person gets a number, the log gets the reason.
    const ref = randomUUID().slice(0, 8);
    this.log.error({ err, ref, method: req.method, route: req.routeOptions?.url }, 'request failed');
    void reply.status(500).send({ error: { code: 'fault', message: `Something went wrong on our side. Nothing was saved. If it happens again, tell your administrator the number ${ref}.` } });
  }
}
