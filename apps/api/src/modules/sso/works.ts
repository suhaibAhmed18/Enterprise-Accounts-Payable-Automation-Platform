import type { Trx } from '../../core/db.js';

/** Whether people could still get in without passwords: a provider is on, and an administrator has really used it. */
export const companySignInWorks = async (trx: Trx): Promise<boolean> =>
  (await trx.selectFrom('signInProviders').select('id').where('active', '=', true).where('adminUsedAt', 'is not', null).limit(1).executeTakeFirst()) !== undefined;
