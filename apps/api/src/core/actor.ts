import { companiesFor, type Grant, mayIn, maySomewhere, type Permission } from '@apex/shared';
import { forbidden, notFound } from './problem.js';

/** Who is doing something: a person, a key of another system, or Apex AP itself. */
export class Actor {
  constructor(
    readonly kind: 'person' | 'system' | 'key',
    readonly id: string | null,
    readonly name: string,
    readonly grants: readonly Grant[],
    readonly ip: string | null = null,
    readonly session: { id: string; complete: boolean; confirmedAt: Date } | null = null,
  ) {}

  /** Every check is a question about one company. Null asks about something that belongs to all of them. */
  may(permission: Permission, companyId: string | null): boolean {
    return this.kind === 'system' || mayIn(this.grants, permission, companyId);
  }
  somewhere(permission: Permission): boolean {
    return this.kind === 'system' || maySomewhere(this.grants, permission);
  }
  companies(permission: Permission): 'all' | string[] {
    return this.kind === 'system' ? 'all' : companiesFor(this.grants, permission);
  }
  /** For records they may not even know about: the answer is the same as for one that does not exist. */
  see(permission: Permission, companyId: string | null, what: string): void {
    if (!this.may(permission, companyId)) throw notFound(what);
  }
  must(permission: Permission, companyId: string | null, message?: string): void {
    if (!this.may(permission, companyId)) throw forbidden(message);
  }
  /** The id of a person. Fails for anyone else, so that nothing is signed by a machine. */
  get person(): string {
    if (this.kind !== 'person' || !this.id) throw forbidden('Only a person can do this.');
    return this.id;
  }
}

export const SYSTEM = new Actor('system', null, 'Apex AP', []);
