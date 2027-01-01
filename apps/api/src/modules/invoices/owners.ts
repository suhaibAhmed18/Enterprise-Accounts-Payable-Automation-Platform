import { Injectable } from '@nestjs/common';
import { FOR_PURCHASING, type ProblemKind, type Role } from '@apex/shared';
import { sql } from 'kysely';
import type { Trx } from '../../core/db.js';

const roleFor = (kind: ProblemKind): Role => (FOR_PURCHASING.includes(kind) ? 'purchasing' : ['bank', 'supplier_blocked', 'export'].includes(kind) ? 'lead' : kind === 'approver' ? 'controller' : 'clerk');
const INSTEAD: Role[] = ['lead', 'controller', 'clerk'];

/** Gives every problem to one person, so that nobody has to ask who has it. */
@Injectable()
export class Owners {
  async choose(trx: Trx, kind: ProblemKind, companyId: string, first: (string | null)[] = []): Promise<{ ownerId: string | null; ownerRole: Role }> {
    const ownerRole = roleFor(kind);
    for (const role of [ownerRole, ...INSTEAD.filter((r) => r !== ownerRole)]) {
      const { rows } = await sql<{ id: string }>`
        select u.id from app.users u
        where u.active and exists (select 1 from app.grants g where g.user_id = u.id and g.role = ${role} and (g.company_id is null or g.company_id = ${companyId}))
          and not exists (select 1 from app.absences a where a.user_id = u.id and current_date between a.first_day and a.last_day)
        order by array_position(${first.filter(Boolean)}::uuid[], u.id) nulls last,
          (select count(*) from app.problems p where p.owner_id = u.id and p.state = 'open'), u.id
        limit 1`.execute(trx);
      if (rows[0]) return { ownerId: rows[0].id, ownerRole };
    }
    return { ownerId: null, ownerRole };
  }
}
