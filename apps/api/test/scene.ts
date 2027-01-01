import type { Rule } from '@apex/shared';
import { type Client, PASSWORD, startWorld, type World } from './world.js';

/** Northfield, as in the preview: three companies, the people who work there, their suppliers and orders. */
export async function northfield(env: Record<string, string> = {}) {
  const w = await startWorld(env);
  const mfg = await w.company('Northfield Manufacturing');
  const log = await w.company('Northfield Logistics');
  const people = {
    amy: await w.person('Amy Chen', ['clerk']),
    marcus: await w.person('Marcus Bell', ['lead']),
    dana: await w.person('Dana Ortiz', ['purchasing']),
    tom: await w.person('Tom Reyes', ['approver']),
    laura: await w.person('Laura Simmons', ['approver']),
    priya: await w.person('Priya Nair', ['controller']),
    paul: await w.person('Paul Grant', ['controller']),
  };
  const supplier = async (name: string, more: object = {}) => (await people.marcus.post('suppliers', { name, email: `billing@${name.toLowerCase().replace(/\W+/g, '')}.test`, ...more })).id as string;
  const cascade = await supplier('Cascade Rack & Shelving');
  const order = (number: string, supplierId: string, lines: [string, string, string][], companyId = mfg) =>
    people.dana.post('orders', { companyId, supplierId, number, lines: lines.map(([description, quantity, unitPrice], i) => ({ lineNo: i + 1, description, quantity, unitPrice })) });
  await order('10482', cascade, [['Pallet rack beam, 96 in', '250', '46.50'], ['Wire deck, 42 x 46 in', '180', '21.75']]);

  /** Rules are written by one controller and published by the other. */
  const rules = async (list: Rule[]) => {
    const { live, draft } = await people.priya.get('rules');
    const saved = await people.priya.put('rules/draft', { rules: list, version: draft?.version ?? live?.version ?? 0 });
    await people.paul.post(`rules/${saved.id}/publish`);
  };
  const person = (c: Client) => ({ kind: 'person', id: c.id }) as const;
  const simple: Rule[] = [{ id: 'all', name: 'Everything', when: [], steps: [{ name: 'Manager', need: 'one', approvers: [person(people.tom)] }] }];

  const good = { supplierName: 'Cascade Rack & Shelving', number: 'CR-48213', date: '2027-01-02', dueDate: '2027-02-01', orderNumber: '10482', subtotal: '15540.00', tax: '932.40', taxRate: '6', total: '16472.40', lines: [['Pallet rack beam, 96 in', '250', '46.50'], ['Wire deck, 42 x 46 in', '180', '21.75']] };
  const add = async (content: object, who: Client = people.amy, companyId = mfg) => { const [f] = await who.upload(companyId, { content }); await w.drain(); return f!.id!; };
  const see = (id: string, who: Client = people.marcus) => who.get(`invoices/${id}`);
  const kinds = async (id: string) => (await see(id)).problems.map((p: { kind: string }) => p.kind);
  /** What the form sends back for an invoice, with some changes. */
  const form = async (id: string, change: object = {}) => {
    const v = await see(id);
    return { companyId: v.companyId, supplierId: v.supplierId, supplierName: v.supplierName, branchId: v.branchId, departmentId: v.departmentId, number: v.number, date: v.invoiceDate, dueDate: v.dueDate, orderNumber: v.orderNumber, currency: v.currency, subtotal: v.subtotal, freight: v.freight, tax: v.tax, taxRate: v.taxRate, total: v.total, version: v.version,
      lines: v.lines.map((l: Record<string, unknown>) => ({ id: l.id, itemNumber: l.itemNumber, description: l.description, quantity: l.quantity, unitPrice: l.unitPrice, amount: l.amount, orderLineId: l.orderLineId, accountId: l.accountId, costCenterId: l.costCenterId })), ...change };
  };
  return { w, mfg, log, ...people, supplier, order, cascade, rules, person, simple, good, add, see, kinds, form, PASSWORD };
}
export type Scene = Awaited<ReturnType<typeof northfield>> & { w: World };
