export interface SupplierRow { id: string; name: string; email: string | null; city: string | null; state: string | null; taxIdLast4: string | null; blockedReason: string | null; ordersNotNeeded: boolean; bankChange: boolean; accounts: string[] }
export interface BankChange {
  id: string; bankName: string | null; last4: string; state: 'open' | 'called' | 'confirmed' | 'refused'; openedAt: string; enteredById: string | null; enteredBy: string | null;
  calledAt: string | null; calledById: string | null; calledBy: string | null; calledNumber: string | null; calledPerson: string | null; decidedAt: string | null; decidedBy: string | null; note: string | null; invoiceId: string | null; invoiceNumber: string | null;
}
export interface Supplier {
  id: string; name: string; email: string | null; phone: string | null; street: string | null; city: string | null; state: string | null; zip: string | null; taxIdLast4: string | null; termsDays: number | null; ordersNotNeeded: boolean; blockedReason: string | null; version: number;
  companies: { companyId: string; companyName: string; erpNumber: string | null; accountId: string | null; accountNumber: string | null; accountName: string | null; costCenterId: string | null; costCenterName: string | null }[];
  bankAccounts: { id: string; bankName: string | null; last4: string; active: boolean; confirmedAt: string; confirmedBy: string | null }[];
  bankChanges: BankChange[];
}
