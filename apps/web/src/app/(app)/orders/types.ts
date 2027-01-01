export type OrderState = 'open' | 'closed' | 'canceled';
export const ORDER_STATES: Record<OrderState, string> = { open: 'Open', closed: 'Closed', canceled: 'Canceled' };
export interface OrderRow { id: string; number: string; orderDate: string | null; currency: string; total: string; state: OrderState; companyId: string; companyName: string; supplierId: string; supplierName: string; invoiced: string }
export interface Order extends Omit<OrderRow, 'invoiced'> {
  buyerId: string | null; buyerName: string | null; erpId: string | null;
  lines: { id: string; lineNo: number; itemNumber: string | null; description: string; quantity: string; unitPrice: string; amount: string; erpInvoiced: string; invoiced: string }[];
  invoices: { id: string; number: string | null; invoiceDate: string | null; total: string | null; state: 'reading' | 'checks' | 'approval' | 'posting' | 'posted' | 'rejected' }[];
}
