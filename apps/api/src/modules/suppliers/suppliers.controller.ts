import { Body, Controller, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { BankBody, CallBody, DecideBody, id, SupplierBody, SupplierQuery } from '@apex/shared';
import { z } from 'zod';
import { Access, Who } from '../../core/access.js';
import type { Actor } from '../../core/actor.js';
import { SuppliersService } from './suppliers.service.js';

const Name = z.object({ name: z.string().trim().min(1).max(200) });

@ApiTags('Suppliers')
@Controller('suppliers')
export class SuppliersController {
  constructor(private readonly suppliers: SuppliersService) {}

  @Get() @Access('suppliers.view') list(@Query({ schema: SupplierQuery }) q: z.output<typeof SupplierQuery>) {
    return this.suppliers.list(q);
  }
  @Get('similar') @Access('suppliers.view') similar(@Query({ schema: Name }) q: z.output<typeof Name>) {
    return this.suppliers.similar(q.name);
  }
  @Get(':id') @Access('suppliers.view') one(@Who() who: Actor, @Param('id', { schema: id }) supplier: string) {
    return this.suppliers.one(who, supplier);
  }
  @Post() @Access('suppliers.edit') add(@Who() who: Actor, @Body({ schema: SupplierBody }) body: z.output<typeof SupplierBody>) {
    return this.suppliers.save(who, null, body);
  }
  @Put(':id') @Access('suppliers.edit') change(@Who() who: Actor, @Param('id', { schema: id }) supplier: string, @Body({ schema: SupplierBody }) body: z.output<typeof SupplierBody>) {
    return this.suppliers.save(who, supplier, body);
  }
  @Post(':id/bank') @Access('suppliers.edit', { fresh: true }) bank(@Who() who: Actor, @Param('id', { schema: id }) supplier: string, @Body({ schema: BankBody }) body: z.output<typeof BankBody>) {
    return this.suppliers.addBank(who, supplier, body);
  }
  @Post('bank-changes/:id/called') @HttpCode(204) @Access('suppliers.edit') async called(@Who() who: Actor, @Param('id', { schema: id }) change: string, @Body({ schema: CallBody }) body: z.output<typeof CallBody>) {
    await this.suppliers.called(who, change, body);
  }
  @Post('bank-changes/:id/confirm') @HttpCode(204) @Access('suppliers.confirm', { fresh: true }) async confirm(@Who() who: Actor, @Param('id', { schema: id }) change: string) {
    await this.suppliers.confirm(who, change);
  }
  @Post('bank-changes/:id/refuse') @HttpCode(204) @Access('suppliers.edit') async refuse(@Who() who: Actor, @Param('id', { schema: id }) change: string, @Body({ schema: DecideBody }) body: z.output<typeof DecideBody>) {
    await this.suppliers.refuse(who, change, body.note);
  }
}
