const NAME = 'draft opened-last';
export interface Opened { id: string; label: string; note?: string }

/** The invoices somebody opened last, in this tab only. Signing out forgets them together with the drafts. */
export function opened(): Opened[] {
  try { return JSON.parse(sessionStorage.getItem(NAME) ?? '[]') as Opened[]; } catch { return []; }
}
export function remember(one: Opened): void {
  try { sessionStorage.setItem(NAME, JSON.stringify([one, ...opened().filter((o) => o.id !== one.id)].slice(0, 5))); } catch { /* Without a store there is no such list. */ }
}
