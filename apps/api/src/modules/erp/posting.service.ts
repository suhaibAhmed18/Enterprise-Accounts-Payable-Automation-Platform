import { Injectable } from '@nestjs/common';

/** Sends approved invoices to the ERP of their company. */
@Injectable()
export class PostingService {
  async run(_invoiceId: string, _lastTry: boolean): Promise<void> {}
}
