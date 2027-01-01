import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { Database } from '../../core/db.js';
import { tooMany } from '../../core/problem.js';

/** Slows down guessing: after a few wrong tries a pause that doubles, up to 15 minutes. Counts in the database, for all servers. */
@Injectable()
export class Attempts {
  constructor(private readonly db: Database) {}

  async mayTry(...keys: string[]): Promise<void> {
    const row = await this.db.k.selectFrom('attempts').select((e) => e.fn.max('blockedUntil').as('until')).where('key', 'in', keys).executeTakeFirst();
    const left = row?.until ? Math.ceil((new Date(row.until).getTime() - Date.now()) / 1000) : 0;
    if (left > 0) throw tooMany(`Too many wrong tries. Try again in ${left > 90 ? `${Math.ceil(left / 60)} minutes` : `${left} seconds`}.`, left);
  }

  /**
   * Counts a try before it is looked at, and `worked` takes it back. Counted afterwards, a hundred tries at the same moment would
   * all be looked at. Not part of the transaction of the sign-in, because that one is rolled back when it fails.
   */
  async take(key: string, free: number): Promise<void> {
    while (!(await this.count(key, free, true))) await this.mayTry(key);
  }
  /** For what is only known to be wrong afterwards, such as tries from one address. */
  async failed(key: string, free: number): Promise<void> {
    await this.count(key, free, false);
  }
  private async count(key: string, free: number, onlyIfOpen: boolean): Promise<boolean> {
    const { rows } = await sql`insert into app.attempts as a (key, fails) values (${key}, 1)
      on conflict (key) do update set
        fails = case when a.last_at < now() - interval '1 day' then 1 else a.fails + 1 end,
        last_at = now(),
        blocked_until = case when a.last_at >= now() - interval '1 day' and a.fails + 1 >= ${free}
          then now() + least(interval '15 minutes', interval '15 seconds' * power(2, least(a.fails + 1 - ${free}, 10))) end
        where not ${onlyIfOpen} or a.blocked_until is null or a.blocked_until <= now()
      returning key`.execute(this.db.k);
    return rows.length > 0;
  }
  async worked(key: string): Promise<void> {
    await this.db.k.deleteFrom('attempts').where('key', '=', key).execute();
  }
}
