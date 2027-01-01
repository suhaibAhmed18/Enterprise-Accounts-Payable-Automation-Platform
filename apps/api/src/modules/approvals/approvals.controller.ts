import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ApproveBody, id, optional, RejectBody } from '@apex/shared';
import { z } from 'zod';
import { Access, Who } from '../../core/access.js';
import type { Actor } from '../../core/actor.js';
import { ApprovalsService } from './approvals.service.js';
import { DraftBody, GroupBody, RulesService, TryBody } from './rules.service.js';

const PassOn = z.object({ from: id, to: id, note: optional(500) });
type Out<T extends z.ZodType> = z.output<T>;

@ApiTags('Approvals')
@Controller()
export class ApprovalsController {
  constructor(
    private readonly approvals: ApprovalsService,
    private readonly rules: RulesService,
  ) {}

  @Get('approvals') @Access('invoices.view') async mine(@Who() who: Actor) {
    const [waiting, decided] = await Promise.all([this.approvals.waitingFor(who), this.approvals.decidedBy(who)]);
    return { waiting, decided };
  }
  @Post('invoices/:id/approve') @HttpCode(204) @Access('invoices.view') async approve(@Who() who: Actor, @Param('id', { schema: id }) invoice: string, @Body({ schema: ApproveBody }) body: Out<typeof ApproveBody>) {
    await this.approvals.approve(who, invoice, body);
  }
  @Post('invoices/:id/refuse') @HttpCode(204) @Access('invoices.view') async refuse(@Who() who: Actor, @Param('id', { schema: id }) invoice: string, @Body({ schema: RejectBody }) body: Out<typeof RejectBody>) {
    await this.approvals.reject(who, invoice, body);
  }
  @Post('invoices/:id/pass') @HttpCode(204) @Access('invoices.view') async pass(@Who() who: Actor, @Param('id', { schema: id }) invoice: string, @Body({ schema: PassOn }) body: Out<typeof PassOn>) {
    await this.approvals.pass(who, invoice, body.from, body.to, body.note);
  }

  @Get('rules') @Access('rules.view') overview() {
    return this.rules.overview();
  }
  @Get('rules/choices') @Access('rules.view') choices(@Who() who: Actor) {
    return this.rules.choices(who);
  }
  @Get('rules/:id') @Access('rules.view') version(@Param('id', { schema: id }) version: string) {
    return this.rules.version(version);
  }
  @Put('rules/draft') @Access('rules.edit') save(@Who() who: Actor, @Body({ schema: DraftBody }) body: Out<typeof DraftBody>) {
    return this.rules.saveDraft(who, body);
  }
  @Delete('rules/draft') @HttpCode(204) @Access('rules.edit') async drop(@Who() who: Actor) {
    await this.rules.dropDraft(who);
  }
  @Post('rules/try') @HttpCode(200) @Access('rules.edit') tryOut(@Who() who: Actor, @Body({ schema: TryBody }) body: Out<typeof TryBody>) {
    return this.rules.tryOut(who, body.rules);
  }
  @Post('rules/:id/publish') @HttpCode(204) @Access('rules.edit', { fresh: true }) async publish(@Who() who: Actor, @Param('id', { schema: id }) version: string) {
    await this.rules.publish(who, version);
  }
  @Post('approver-groups') @Access('rules.edit', { fresh: true }) addGroup(@Who() who: Actor, @Body({ schema: GroupBody }) body: Out<typeof GroupBody>) {
    return this.rules.saveGroup(who, null, body);
  }
  @Put('approver-groups/:id') @Access('rules.edit', { fresh: true }) group(@Who() who: Actor, @Param('id', { schema: id }) group: string, @Body({ schema: GroupBody }) body: Out<typeof GroupBody>) {
    return this.rules.saveGroup(who, group, body);
  }
}
