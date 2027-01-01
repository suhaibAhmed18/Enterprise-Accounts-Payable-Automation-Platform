import { Body, Controller, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { day, id } from '@apex/shared';
import { z } from 'zod';
import { Access, Who } from '../../core/access.js';
import type { Actor } from '../../core/actor.js';
import { ConnectionBody, ErpCompanyBody, ErpService } from './erp.service.js';
import { PostingService } from './posting.service.js';

const SendBody = z.object({ postingDate: day.nullish().transform((v) => v ?? null) });

@ApiTags('Connections')
@Controller()
export class ErpController {
  constructor(
    private readonly erp: ErpService,
    private readonly posting: PostingService,
  ) {}

  @Get('connections') @Access('erp.view') list(@Who() who: Actor) {
    return this.erp.list(who);
  }
  @Post('connections') @Access('erp.edit', { fresh: true }) add(@Who() who: Actor, @Body({ schema: ConnectionBody }) body: z.output<typeof ConnectionBody>) {
    return this.erp.save(who, null, body);
  }
  @Put('connections/:id') @Access('erp.edit', { fresh: true }) change(@Who() who: Actor, @Param('id', { schema: id }) connection: string, @Body({ schema: ConnectionBody }) body: z.output<typeof ConnectionBody>) {
    return this.erp.save(who, connection, body);
  }
  @Post('connections/:id/test') @HttpCode(200) @Access('erp.edit') test(@Who() who: Actor, @Param('id', { schema: id }) connection: string) {
    return this.erp.test(who, connection);
  }
  @Put('companies/:id/erp') @HttpCode(204) @Access('erp.edit', { fresh: true }) async link(@Who() who: Actor, @Param('id', { schema: id }) company: string, @Body({ schema: ErpCompanyBody }) body: z.output<typeof ErpCompanyBody>) {
    await this.erp.link(who, company, body);
  }
  @Get('companies/:id/erp/dimensions') @Access('erp.edit') dimensions(@Who() who: Actor, @Param('id', { schema: id }) company: string) {
    return this.erp.dimensions(who, company);
  }
  @Post('companies/:id/erp/sync') @HttpCode(204) @Access('erp.view') async sync(@Who() who: Actor, @Param('id', { schema: id }) company: string) {
    await this.erp.syncNow(who, company);
  }
  @Post('invoices/:id/send') @HttpCode(204) @Access('invoices.post') async send(@Who() who: Actor, @Param('id', { schema: id }) invoice: string, @Body({ schema: SendBody }) body: z.output<typeof SendBody>) {
    await this.posting.again(who, invoice, body.postingDate);
  }
}
