import type { CSSProperties, ReactNode } from 'react';
import { Press, Tip } from '@/ui';
import s from './reports.module.css';

/** One bar for each row, in a real table, so that the numbers can be read without the bars. */
export function Bars({ label, head, rows }: { label: string; head: [name: string, value: string]; rows: { key: string; name: ReactNode; note?: string; value: number; say: string }[] }) {
  const most = Math.max(...rows.map((r) => r.value), 1);
  return (
    <table className={s.bars}>
      <caption className="hidden-text">{label}</caption>
      <thead className="hidden-text"><tr><th scope="col">{head[0]}</th><th scope="col">{head[1]}</th></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key}>
            <th scope="row">{r.name}{r.note && <small>{r.note}</small>}</th>
            <td><span className={s.bar} style={{ '--part': `${Math.max(0, (r.value / most) * 100)}%` } as CSSProperties} /><span>{r.say}</span></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** One column for each month, in order. */
export function Columns({ label, rows }: { label: string; rows: { key: string; name: string; value: number; say: string; more: string }[] }) {
  const most = Math.max(...rows.map((r) => r.value), 1);
  return (
    <ol className={s.columns} aria-label={label}>
      {rows.map((r) => (
        <li key={r.key}>
          <Tip text={r.more}>
            <Press className={s.column}>
              <b>{r.say}</b>
              <span className="hidden-text">{r.more}</span>
              <i style={{ '--part': Math.max(0, r.value / most) } as CSSProperties} />
            </Press>
          </Tip>
          <span aria-hidden="true">{r.name}</span>
        </li>
      ))}
    </ol>
  );
}
