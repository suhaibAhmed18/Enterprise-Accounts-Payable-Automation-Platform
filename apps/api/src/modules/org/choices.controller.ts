import { Controller, Get, Param } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { id, type Role } from '@apex/shared';
import { Access, Who } from '../../core/access.js';
import type { Actor } from '../../core/actor.js';
import { Database } from '../../core/db.js';

/** Short lists for the dropdowns of one company. */
@ApiTags('Companies')
@Controller('companies/:id/choices')
export class ChoicesController {
  constructor(private readonly db: Database) {}

  @Get() @Access('invoices.view') async all(@Who() who: Actor, @Param('id', { schema: id }) companyId: string) {
    who.see('invoices.view', companyId, 'This company');
    const k = this.db.k;
    const people = (roles: Role[]) => k.selectFrom('users as u').select(['u.id', 'u.name', 'u.title']).where('u.active', '=', true).where((e) => e.exists(e.selectFrom('grants as g').select('g.role').whereRef('g.userId', '=', 'u.id').where('g.role', 'in', roles).where((o) => o.or([o('g.companyId', 'is', null), o('g.companyId', '=', companyId)])))).orderBy('u.name').execute();
    const [accounts, costCenters, branches, departments, workers, approvers] = await Promise.all([
      k.selectFrom('accounts').select(['id', 'number', 'name']).where('companyId', '=', companyId).where('active', '=', true).orderBy('number').execute(),
      k.selectFrom('costCenters').select(['id', 'code', 'name']).where('companyId', '=', companyId).where('active', '=', true).orderBy('code').execute(),
      k.selectFrom('branches').select(['id', 'name']).where('companyId', '=', companyId).where('active', '=', true).orderBy('name').execute(),
      k.selectFrom('departments').select(['id', 'name', 'branchId']).where('companyId', '=', companyId).where('active', '=', true).orderBy('name').execute(),
      people(['clerk', 'lead', 'purchasing', 'controller']),
      people(['approver', 'controller', 'lead', 'purchasing']),
    ]);
    return { accounts, costCenters, branches, departments, workers, approvers };
  }
}
