import { Body, Controller, Delete, Get, HttpCode, Injectable, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { day, id as uuid, text } from '@apex/shared';
import { z } from 'zod';
import { Access, Who } from '../../core/access.js';
import type { Actor } from '../../core/actor.js';
import { newToken, sha256 } from '../../core/crypto.js';
import { type Scope, SCOPES } from '../../core/key-actor.js';
import { invalid, notFound } from '../../core/problem.js';
import { Work } from '../../core/work.js';

const KeyBody = z.object({
  name: text('a name for the other system', 80),
  scopes: z.array(z.enum(Object.keys(SCOPES) as [Scope, ...Scope[]])).min(1, 'Choose at least one.').transform((s) => [...new Set(s)]),
  /** Null is every company, also those that are added later. */
  companyIds: z.array(uuid).min(1, 'Choose at least one company.').max(200).nullable(),
  lastDay: day.nullish().transform((v) => v ?? null),
});

@Injectable()
export class KeysService {
  constructor(private readonly work: Work) {}

  async list(who: Actor) {
    who.must('erp.view', null, 'Keys are managed by administrators of all companies.');
    const rows = await this.work.read.selectFrom('apiKeys as k').leftJoin('users as u', 'u.id', 'k.createdBy').select(['k.id', 'k.name', 'k.prefix', 'k.scopes', 'k.companyIds', 'k.createdAt', 'u.name as createdBy', 'k.expiresAt', 'k.lastUsedAt', 'k.revokedAt']).orderBy('k.createdAt', 'desc').execute();
    return { keys: rows, scopes: SCOPES };
  }

  /** The key is in this answer and nowhere else, ever again. */
  async add(who: Actor, body: z.output<typeof KeyBody>): Promise<{ id: string; key: string }> {
    who.must('erp.edit', null, 'Only an administrator of all companies can make keys.');
    const key = `apex_${newToken()}`;
    return this.work.run(who, async (ctx) => {
      if (body.companyIds) {
        const known = await ctx.trx.selectFrom('companies').select('id').where('id', 'in', body.companyIds).execute();
        if (known.length !== new Set(body.companyIds).size) throw invalid('One of these companies does not exist.');
      }
      if (body.lastDay && body.lastDay < new Date().toISOString().slice(0, 10)) throw invalid('The last day is in the past.', { lastDay: 'Choose a day in the future.' });
      const { id } = await ctx.trx.insertInto('apiKeys').values({ name: body.name, prefix: key.slice(0, 11), keyHash: sha256(key), scopes: body.scopes, companyIds: body.companyIds, createdBy: who.person, expiresAt: body.lastDay ? new Date(new Date(`${body.lastDay}T00:00:00Z`).getTime() + 36 * 3_600_000) : null }).returning('id').executeTakeFirstOrThrow();
      ctx.audit({ action: 'key.added', entity: 'key', entityId: id, label: body.name, data: { scopes: body.scopes, companies: body.companyIds ?? 'all', lastDay: body.lastDay } });
      return { id, key };
    });
  }
  async revoke(who: Actor, id: string): Promise<void> {
    who.must('erp.edit', null, 'Only an administrator of all companies can withdraw keys.');
    await this.work.run(who, async (ctx) => {
      const k = await ctx.trx.updateTable('apiKeys').set({ revokedAt: new Date() }).where('id', '=', id).where('revokedAt', 'is', null).returning('name').executeTakeFirst();
      if (!k) throw notFound('This key');
      ctx.audit({ action: 'key.revoked', entity: 'key', entityId: id, label: k.name });
    });
  }
}

@ApiTags('Connections')
@Controller('api-keys')
export class KeysController {
  constructor(private readonly keys: KeysService) {}

  @Get() @Access('erp.view') list(@Who() who: Actor) {
    return this.keys.list(who);
  }
  @Post() @Access('erp.edit', { fresh: true }) add(@Who() who: Actor, @Body({ schema: KeyBody }) body: z.output<typeof KeyBody>) {
    return this.keys.add(who, body);
  }
  @Delete(':id') @HttpCode(204) @Access('erp.edit', { fresh: true }) async revoke(@Who() who: Actor, @Param('id', { schema: uuid }) id: string) {
    await this.keys.revoke(who, id);
  }
}
