import { Controller, Get, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { FastifyReply } from 'fastify';
import { sql } from 'kysely';
import { Access } from './access.js';
import { Database } from './db.js';

@ApiExcludeController()
@Controller()
export class HealthController {
  constructor(private readonly db: Database) {}

  /** The process runs. */
  @Get('healthz') @Access('anyone') alive() {
    return { ok: true };
  }
  /** It can also work: the database answers. */
  @Get('readyz') @Access('anyone') async ready(@Res({ passthrough: true }) reply: FastifyReply) {
    const ok = await sql`select 1 from app.settings`.execute(this.db.k).then(() => true, () => false);
    if (!ok) void reply.status(503);
    return { ok };
  }
}
