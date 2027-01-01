'use client';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useTime } from '@/lib/time';
import list from '@/parts/list.module.css';
import { Failed, Flag, Loading, Section } from '@/parts/page';

interface Run { startedAt: string; endedAt: string | null; good: boolean | null; note: string | null; bytes: number | null }

/** Whether the nightly backup still works. The installation guide says how to bring one back. */
export function Backups() {
  const sayTime = useTime();
  const state = useQuery({ queryKey: ['backups'], queryFn: () => api.get<{ latest: Run | null; good: Run | null; check: Run | null; late: boolean }>('settings/backups') });
  const b = state.data;
  return (
    <Section title="Backups">
      {state.isError ? <Failed error={state.error} again={() => void state.refetch()} /> : !b ? <Loading what="the backups" /> : !b.latest ? <p>No backup was ever made by the backup service of Apex AP. If you do not save this server in another way, start it today. The installation guide shows how.</p> : (
        <ul className={list.entries}>
          <li>
            <div><b>Last backup</b><span>{b.good ? sayTime(b.good.startedAt) : 'None has worked yet'}{b.latest.good === false && `. The newest attempt failed: ${b.latest.note}`}</span></div>
            <Flag tone={b.late ? 'coral' : b.latest.good === false ? 'sun' : 'done'}>{b.late ? 'Missing' : b.latest.good === false ? 'Last attempt failed' : 'Works'}</Flag>
          </li>
          <li>
            <div><b>Last restore test</b><span>{b.check ? `${sayTime(b.check.startedAt)}. ${b.check.note ?? ''}` : 'Comes on Sunday. A backup is then really restored and compared.'}</span></div>
            {b.check && <Flag tone={b.check.good === false ? 'coral' : b.check.good ? 'done' : undefined}>{b.check.good === false ? 'Not usable' : b.check.good ? 'Works' : 'Running'}</Flag>}
          </li>
        </ul>
      )}
    </Section>
  );
}
