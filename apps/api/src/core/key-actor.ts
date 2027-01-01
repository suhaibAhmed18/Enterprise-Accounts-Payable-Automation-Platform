import { Actor } from './actor.js';

export const SCOPES = {
  'invoices.read': 'Read invoices and their pages',
  'invoices.add': 'Add invoices',
  'invoices.post': 'Say that approved invoices were posted or refused',
  'master.write': 'Send suppliers, accounts, cost centers and orders',
} as const;
export type Scope = keyof typeof SCOPES;

/** Another system. It may do what its key says, in the companies of the key, and never anything that a person has to sign for. */
export class KeyActor extends Actor {
  constructor(
    readonly keyId: string,
    name: string,
    readonly scopes: readonly Scope[],
    readonly only: readonly string[] | null,
    ip: string | null,
  ) {
    super('key', keyId, name, [], ip);
  }
  override may(_permission: unknown, companyId: string | null): boolean {
    return this.only === null || (companyId !== null && this.only.includes(companyId));
  }
  override somewhere(): boolean {
    return true;
  }
  override companies(): 'all' | string[] {
    return this.only === null ? 'all' : [...this.only];
  }
}
