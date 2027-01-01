import type { Finding, InvoiceState, ProblemKind, Words } from '@apex/shared';

export interface Box { page: number; x: number; y: number; w: number; h: number }
export interface Problem {
  id: string;
  kind: ProblemKind;
  name: string;
  group: string;
  tone: 'sun' | 'coral' | 'sky';
  field: Finding['field'] | null;
  state: string;
  facts: Record<string, unknown>;
  words: Words;
  owner: { id: string | null; name: string };
  since: string;
  canAccept: boolean;
  canWork: boolean;
  ended?: { at: string; by: string | null; reason: string | null };
}
export interface Line {
  id: string;
  lineNo: number;
  itemNumber: string | null;
  description: string;
  quantity: string;
  unitPrice: string;
  amount: string;
  orderLineId: string | null;
  orderLineNo: number | null;
  accountId: string | null;
  accountNumber: string | null;
  accountName: string | null;
  costCenterId: string | null;
  costCenterName: string | null;
}
export interface Task { id: string; userId: string; name: string; insteadOf: string | null; state: 'open' | 'approved' | 'rejected' | 'passed'; comment: string | null; decidedAt: string | null; createdAt: string }
export interface Invoice {
  id: string;
  companyId: string;
  companyName: string;
  supplierId: string | null;
  supplierName: string | null;
  supplierEmail: string | null;
  supplierPhone: string | null;
  branchId: string | null;
  departmentId: string | null;
  departmentName: string | null;
  state: InvoiceState;
  source: 'upload' | 'email' | 'api';
  sender: string | null;
  number: string | null;
  invoiceDate: string | null;
  dueDate: string | null;
  orderNumber: string | null;
  orderId: string | null;
  orderFound: string | null;
  currency: string;
  subtotal: string | null;
  freight: string | null;
  tax: string | null;
  taxRate: string | null;
  total: string | null;
  bankLast4: string | null;
  unsure: string[];
  readingProblem: string | null;
  fileName: string | null;
  enteredByName: string | null;
  receivedAt: string;
  postingDate: string | null;
  postedAt: string | null;
  erpNumber: string | null;
  erpKind: string | null;
  endedReason: string | null;
  version: number;
  found: Partial<Record<string, { value: string; confidence: number; box?: Box }>>;
  lines: Line[];
  problems: Problem[];
  solved: Problem[];
  approval: { ruleName: string; version: number; state: string; steps: { id: string; name: string; need: 'all' | 'one'; state: 'waiting' | 'open' | 'done'; tasks: Task[] }[] } | null;
  comments: { id: string; text: string; createdAt: string; by: string | null }[];
  history: { seq: number; at: string; actorName: string; action: string; data: Record<string, unknown> }[];
  postings: { id: string; state: string; message: string | null; startedAt: string }[];
  bankChange: { id: string; state: string; last4: string; calledById: string | null; calledBy: string | null; calledAt: string | null; calledNumber: string | null; calledPerson: string | null; enteredById: string | null } | null;
  can: Record<'edit' | 'settle' | 'answer' | 'reject' | 'reopen' | 'decide' | 'pass' | 'post' | 'confirmBank', boolean>;
}
export interface Choices {
  accounts: { id: string; number: string; name: string }[];
  costCenters: { id: string; code: string; name: string }[];
  branches: { id: string; name: string }[];
  departments: { id: string; name: string; branchId: string | null }[];
  workers: { id: string; name: string; title: string | null }[];
  approvers: { id: string; name: string; title: string | null }[];
}
/** Where a problem stands on the page. Our fields and those of the reader have slightly different names. */
export const placeOf = (v: Invoice, field: string | null): Box | null => {
  const name = field === 'company' ? 'billTo' : field === 'supplier' ? 'supplierName' : field === 'bank' ? 'accountNumber' : field;
  return (name && v.found[name]?.box) || null;
};
