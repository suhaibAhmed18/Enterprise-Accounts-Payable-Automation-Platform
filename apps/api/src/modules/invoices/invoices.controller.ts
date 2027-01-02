import { Body, Controller, Get, HttpCode, Param, Post, Put, Query, Req as Request, Res } from '@nestjs/common';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import { AskBody, CommentBody, id, InvoiceBody, InvoiceQuery, PassBody, ProblemQuery, ReasonBody } from '@apex/shared';
import type { FastifyReply } from 'fastify';
import { z } from 'zod';
import { Access, type Req, Who } from '../../core/access.js';
import type { Actor } from '../../core/actor.js';
import { invalid } from '../../core/problem.js';
import { InvoicesService } from './invoices.service.js';

const Reason = ReasonBody;
type Body_<T extends z.ZodType> = z.output<T>;

@ApiTags('Invoices')
@Controller('invoices')
export class InvoicesController {
  constructor(private readonly invoices: InvoicesService) {}

  @Get() @Access('invoices.view') list(@Who() who: Actor, @Query({ schema: InvoiceQuery }) q: Body_<typeof InvoiceQuery>) {
    return this.invoices.list(who, q);
  }
  /** How many there are in each state, for the strip above the list. */
  @Get('states') @Access('invoices.view') states(@Who() who: Actor, @Query({ schema: InvoiceQuery.pick({ companyId: true }) }) q: { companyId?: string }) {
    return this.invoices.states(who, q.companyId);
  }
  @Get('stuck') @Access('invoices.view') stuck(@Who() who: Actor, @Query({ schema: ProblemQuery }) q: Body_<typeof ProblemQuery>) {
    return this.invoices.stuck(who, q);
  }

  /** One company and up to 50 files. Each file becomes an invoice of its own. */
  @Post('upload') @HttpCode(200) @ApiConsumes('multipart/form-data') @Access('invoices.edit') async upload(@Who() who: Actor, @Request() req: Req) {
    if (!req.isMultipart()) throw invalid('Send the files as a form.');
    const files: { name: string; bytes: Uint8Array }[] = [];
    let companyId: string | undefined;
    let byPage = false;
    let size = 0;
    for await (const part of req.parts()) {
      if (part.type === 'file') {
        const bytes = await part.toBuffer();
        size += bytes.length;
        // All of it is held in memory until it is checked.
        if (size > 100 * 1024 * 1024) throw invalid('Send at most 100 MB at a time.');
        files.push({ name: part.filename || 'invoice', bytes });
      }
      else if (part.fieldname === 'companyId') companyId = String(part.value);
      else if (part.fieldname === 'byPage') byPage = part.value === 'true';
    }
    const company = id.safeParse(companyId);
    if (!company.success) throw invalid('Choose the company.', { companyId: 'Choose the company.' });
    if (!files.length) throw invalid('Choose at least one file.');
    return this.invoices.upload(who, company.data, files, byPage);
  }

  @Get(':id') @Access('invoices.view') one(@Who() who: Actor, @Param('id', { schema: id }) invoice: string) {
    return this.invoices.one(who, invoice);
  }
  @Get(':id/file') @Access('invoices.view') async file(@Who() who: Actor, @Param('id', { schema: id }) invoice: string, @Res({ passthrough: false }) reply: FastifyReply) {
    const f = await this.invoices.file(who, invoice);
    // Files come from strangers. They are shown by our viewer and never run as a page.
    return reply
      .header('content-type', f.type)
      .header('content-length', f.body.length)
      .header('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`)
      .header('content-security-policy', "default-src 'none'; sandbox")
      .header('cache-control', 'private, max-age=300')
      .send(f.body);
  }
  /** The same as a PDF, for our viewer. Scans and photos become pages. */
  @Get(':id/page') @Access('invoices.view') async page(@Who() who: Actor, @Param('id', { schema: id }) invoice: string, @Res({ passthrough: false }) reply: FastifyReply) {
    const left = new AbortController();
    reply.raw.once('close', () => left.abort());
    const pdf = await this.invoices.page(who, invoice, left.signal);
    return reply.header('content-type', 'application/pdf').header('content-disposition', 'inline').header('content-security-policy', "default-src 'none'; sandbox").header('cache-control', 'private, max-age=300').send(Buffer.from(pdf));
  }
  @Put(':id') @Access('invoices.edit') save(@Who() who: Actor, @Param('id', { schema: id }) invoice: string, @Body({ schema: InvoiceBody }) body: Body_<typeof InvoiceBody>) {
    return this.invoices.save(who, invoice, body);
  }
  @Post(':id/problems/:problem/accept') @HttpCode(204) @Access('invoices.view') async accept(@Who() who: Actor, @Param('id', { schema: id }) invoice: string, @Param('problem', { schema: id }) problem: string, @Body({ schema: Reason }) body: Body_<typeof Reason>) {
    await this.invoices.accept(who, invoice, problem, body.reason);
  }
  @Post(':id/problems/:problem/give') @HttpCode(204) @Access('invoices.view') async give(@Who() who: Actor, @Param('id', { schema: id }) invoice: string, @Param('problem', { schema: id }) problem: string, @Body({ schema: PassBody }) body: Body_<typeof PassBody>) {
    await this.invoices.give(who, invoice, problem, body.userId, body.note);
  }
  @Post(':id/problems/:problem/remind') @HttpCode(200) @Access('invoices.view') remind(@Who() who: Actor, @Param('id', { schema: id }) invoice: string, @Param('problem', { schema: id }) problem: string) {
    return this.invoices.remind(who, invoice, problem);
  }
  @Post(':id/reject') @HttpCode(204) @Access('invoices.edit') async reject(@Who() who: Actor, @Param('id', { schema: id }) invoice: string, @Body({ schema: Reason }) body: Body_<typeof Reason>) {
    await this.invoices.reject(who, invoice, body.reason);
  }
  @Post(':id/reopen') @HttpCode(204) @Access('invoices.settle') async reopen(@Who() who: Actor, @Param('id', { schema: id }) invoice: string, @Body({ schema: Reason }) body: Body_<typeof Reason>) {
    await this.invoices.reopen(who, invoice, body.reason);
  }
  @Post(':id/comments') @HttpCode(204) @Access('invoices.view') async comment(@Who() who: Actor, @Param('id', { schema: id }) invoice: string, @Body({ schema: CommentBody }) body: Body_<typeof CommentBody>) {
    await this.invoices.comment(who, invoice, body.text);
  }
  @Post(':id/ask-supplier') @HttpCode(204) @Access('invoices.view') async ask(@Who() who: Actor, @Param('id', { schema: id }) invoice: string, @Body({ schema: AskBody }) body: Body_<typeof AskBody>) {
    await this.invoices.askSupplier(who, invoice, body);
  }
}
