'use client';
import { useQueries } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { Facts } from '@/parts/page';
import type { Org } from '../companies/org';
import s from './audit.module.css';
import type { Entry } from './page';
import { useTime } from '@/lib/time';
import { readData, sayRecord, sayValue } from './words';

const WHO = { person: '', system: ', by itself', key: ', a connected system' };

/** What opens below a row: where it came from, and every value before and after. */
export function EntryPanel({ entry: e, org }: { entry: Entry; org?: Org }) {
  const sayTime = useTime();
  const { changed, changes } = readData(e.entity, e.data);
  // The trail keeps the ids of people, because names change. They are asked for only when an entry opens that needs them.
  const ids = [...new Set(changes.filter((c) => c.kind === 'person').flatMap((c) => [c.before, c.after]).filter((v): v is string => typeof v === 'string'))];
  const people = useQueries({ queries: ids.map((id) => ({ queryKey: ['people', 'one', id], queryFn: () => api.get<{ name: string }>(`people/${id}`) })) });
  const name = (kind: 'company' | 'branch' | 'person', id: string): string => {
    if (kind === 'company') return org?.companies.find((c) => c.id === id)?.name ?? 'a company that you may not see';
    if (kind === 'branch') return org?.branches.find((b) => b.id === id)?.name ?? 'A branch that you may not see';
    const person = people[ids.indexOf(id)];
    return person?.data?.name ?? (person?.isError ? 'Somebody who you may not see' : 'Loading the name');
  };
  return (
    <div className={s.panel}>
      <Facts
        items={[
          ['Who', `${e.actorName}${WHO[e.actorKind]}`],
          ['From the address', e.ip ?? (e.actorKind === 'system' ? 'Inside Apex AP' : 'Not known')],
          ['When', sayTime(e.at, 'exact')],
          [sayRecord(e.entity), e.label],
          ['In the company', e.entity !== 'company' && e.companyName],
          ['Entry', e.seq.toLocaleString('en-US')],
        ]}
      />
      {changes.length > 0 && (
        // On a phone the rows become blocks. The roles keep it a table for screen readers even then.
        <table role="table" className={changed ? `${s.changes} ${s.pairs}` : s.changes}>
          <caption className="hidden-text">{changed ? 'What changed' : 'What was entered'}</caption>
          <thead role="rowgroup">
            <tr role="row">
              <th role="columnheader" scope="col">{changed ? 'What changed' : 'What was entered'}</th>
              {changed && <th role="columnheader" scope="col">Before</th>}
              <th role="columnheader" scope="col">{changed ? 'After' : 'Value'}</th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {changes.map((c) => (
              <tr key={c.field} role="row">
                <th role="rowheader" scope="row">{c.label}</th>
                {changed && <td role="cell" className={s.before}>{sayValue(c.before, c.kind, name)}</td>}
                <td role="cell">{sayValue(c.after, c.kind, name)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
