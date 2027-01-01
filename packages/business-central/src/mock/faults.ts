/** What goes wrong with a request. Everything except `refuse` leaves the caller without an answer. */
export type MockFault =
  /** Answers with an error and does nothing. */
  | { kind: 'refuse'; status: number; code?: string; message?: string; retryAfter?: string }
  /** Breaks the connection, before or after the work is done. */
  | { kind: 'drop'; when: 'before' | 'after' }
  /** Never answers, and does the work or not. */
  | { kind: 'hang'; when: 'before' | 'after' }
  /** Breaks the connection now, and does the work a little later. */
  | { kind: 'late'; ms: number };

export interface MockFaultRule {
  fault: MockFault;
  method?: string;
  /** Tested against the decoded path and query. */
  path?: RegExp;
  /** How many matching requests pass first. Default 0. */
  skip?: number;
  /** How many requests it hits. Default 1. */
  times?: number;
}

export class Faults {
  #rules: Required<Pick<MockFaultRule, 'skip' | 'times'>>[] & MockFaultRule[] = [];

  add(rule: MockFaultRule): void {
    this.#rules.push({ skip: 0, times: 1, ...rule });
  }

  clear(): void {
    this.#rules = [];
  }

  take(method: string, path: string): MockFault | undefined {
    for (const rule of this.#rules) {
      if (rule.method && rule.method !== method) continue;
      if (rule.path && !rule.path.test(path)) continue;
      if (rule.skip > 0) {
        rule.skip--;
        continue;
      }
      if (rule.times > 0) {
        rule.times--;
        return rule.fault;
      }
    }
    return undefined;
  }
}
