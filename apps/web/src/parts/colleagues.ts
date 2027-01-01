import type { Page as Rows } from '@apex/shared';
import { useQuery } from '@tanstack/react-query';
import type { Person } from '@/app/(app)/people/page';
import { api, query } from '@/lib/api';
import type { Option } from '@/ui';

/** Everybody who works here, or in one company, for choosing one of them. The API answers 200 at a time, and a large group has more. */
export const useColleagues = (companyId?: string) =>
  useQuery({
    queryKey: ['people', 'choices', companyId ?? 'all'],
    queryFn: async () => {
      const rows: Person[] = [];
      for (let page = 1; ; page += 1) {
        const part = await api.get<Rows<Person>>(`people${query({ companyId, page, size: 200 })}`);
        rows.push(...part.rows);
        if (!part.rows.length || rows.length >= part.total) return rows;
      }
    },
  });

/** The people as choices. Somebody who was chosen before and has left since stays in the list, so that the field does not look empty. */
export function withChosen(people: Person[] | undefined, id?: string | null, name?: string | null): Option[] {
  const options = (people ?? []).map((p) => ({ value: p.id, label: p.name, note: p.title ?? p.email }));
  return !id || !name || options.some((o) => o.value === id) ? options : [...options, { value: id, label: name, ...(people && { note: 'Not here any more' }) }];
}
