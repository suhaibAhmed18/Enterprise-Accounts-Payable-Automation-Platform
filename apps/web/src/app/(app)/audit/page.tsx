'use client';
import type { Page as Rows } from '@apex/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Check, CircleAlert } from 'lucide-react';
import { useState } from 'react';
import { useTime } from '@/lib/time';
import { api, query } from '@/lib/api';
import { useSave } from '@/lib/save';
import { Filters } from '@/parts/filters';
import { Ledger } from '@/parts/ledger';
import { Empty, Failed, Loading, Page } from '@/parts/page';
import { Button, DateRangeField, type Days, SearchSelect } from '@/ui';
import { useOrg } from '../companies/org';
import s from './audit.module.css';
import { EntryPanel } from './entry';
import { RECORDS, sayAction, sayRecord } from './words';

export interface Entry {
  seq: number;
  at: string;
  actorKind: 'person' | 'system' | 'key';
  actorId: string | null;
  actorName: string;
  action: string;
  entity: string;
  entityId: string | null;
  companyId: string | null;
  companyName: string | null;
  label: string | null;
  data: Record<string, unknown>;
  ip: string | null;
}
interface Proof {
  good: boolean;
  entries: number;
  problem?: string;
}

const KINDS = Object.entries(RECORDS).map(([value, label]) => ({ value, label }));
/** Somebody who signs in is their own record, so the name would stand there twice. */
const record = (e: Entry) => e.label ?? sayRecord(e.entity);

export default function Audit() {
  const [entity, setEntity] = useState<string | null>(null);
  const [companyId, setCompanyId] = useState<string | null>(null);
  const [days, setDays] = useState<Days | null>(null);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const [proof, setProof] = useState<Proof & { at: string }>();
  const org = useOrg();
  const list = useQuery({
    queryKey: ['audit', entity, companyId, days, page],
    queryFn: () => api.get<Rows<Entry>>(`audit${query({ entity, companyId, from: days?.from, to: days?.to, page })}`),
    placeholderData: keepPreviousData,
  });
  const check = useSave(() => api.post<Proof>('audit/check'), { refresh: [], then: (p) => setProof({ ...p, at: new Date().toISOString() }) });
  const filtered = Boolean(entity || companyId || days);
  /** Every filter starts again at the first page. */
  const filter = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setPage(1);
    setOpen(null);
  };
  const clear = () => {
    setEntity(null);
    setCompanyId(null);
    setDays(null);
    setPage(1);
  };

  return (
    <Page
      title="Audit trail"
      intro="What was changed, by whom and when. Nobody can edit or delete an entry in Apex AP, and the check finds changes that were made directly in the database."
      actions={
        <>
          <Button busy={check.busy} onClick={() => void check.save()}>Check that nothing was changed</Button>
          <a className={s.download} href={`/api/audit/export${query({ entity, companyId, from: days?.from, to: days?.to })}`} download>Download as a table</a>
        </>
      }
    >
      <div role="status">{proof?.good && <Result proof={proof} />}</div>
      <div role="alert">{proof && !proof.good && <Result proof={proof} />}</div>
      <Filters set={(companyId ? 1 : 0) + (days ? 1 : 0)} find={<SearchSelect label="Kind of record" value={entity} onChange={filter(setEntity)} options={KINDS} placeholder="All kinds" nothing="No such kind." />}>
        <SearchSelect label="Company" value={companyId} onChange={filter(setCompanyId)} options={(org.data?.companies ?? []).map((c) => ({ value: c.id, label: c.name, note: c.active ? undefined : 'Switched off' }))} placeholder="All companies" nothing="No company with this name." />
        <DateRangeField label="Days" value={days} onChange={filter(setDays)} />
        {filtered && (
          <div className={s.clear}>
            <Button look="quiet" onClick={clear}>Show everything</Button>
          </div>
        )}
      </Filters>
      {list.isError ? (
        <Failed error={list.error} again={() => void list.refetch()} />
      ) : !list.data ? (
        <Loading what="entries" rows={9} />
      ) : list.data.rows.length === 0 ? (
        <Empty title={filtered ? 'Nothing happened here' : 'Nothing yet'}>{filtered ? 'Choose more days, another company or another kind of record.' : 'The first change in Apex AP starts the trail.'}</Empty>
      ) : (
        <Ledger
          label="Audit trail"
          rows={list.data.rows}
          idOf={(e) => String(e.seq)}
          open={{ id: open, onChange: setOpen, content: (e) => <EntryPanel entry={e} org={org.data} /> }}
          small={(e) => (record(e) === e.actorName ? e.actorName : `${record(e)}, by ${e.actorName}`)}
          paging={{ page, size: list.data.size, total: list.data.total, onChange: filterPage(setPage, setOpen) }}
          columns={[
            { key: 'action', label: 'What happened', cell: (e) => sayAction(e.action, e.data) },
            { key: 'record', label: 'Record', cell: record, leave: 2 },
            { key: 'company', label: 'Company', cell: (e) => e.companyName, leave: 3 },
            { key: 'who', label: 'Who', cell: (e) => e.actorName, leave: 2 },
            { key: 'when', label: 'When', cell: (e) => <When at={e.at} />, end: true },
          ]}
        />
      )}
    </Page>
  );
}

/** On a phone the time stands below the day, so that there is room for what happened. */
function When({ at }: { at: string }) {
  const sayTime = useTime();
  const [time, ...day] = sayTime(at).split(', ').reverse();
  return (
    <time className={s.when} dateTime={at}>
      <span>{day.reverse().join(', ')}</span>
      <i>, </i>
      <span>{time}</span>
    </time>
  );
}

const filterPage = (setPage: (page: number) => void, setOpen: (id: null) => void) => (page: number) => {
  setPage(page);
  setOpen(null);
};

function Result({ proof }: { proof: Proof & { at: string } }) {
  const sayTime = useTime();
  const entries = proof.entries.toLocaleString('en-US');
  return (
    <div className={proof.good ? s.proof : `${s.proof} ${s.broken} lit`}>
      <span aria-hidden="true">{proof.good ? <Check size={30} strokeWidth={3} /> : <CircleAlert size={30} />}</span>
      <div>
        <h2>{proof.good ? 'Nothing was changed' : 'The audit trail was changed'}</h2>
        {proof.good ? (
          <p>All {entries} entries are there, in their order, and each one still says what it said when it was written.</p>
        ) : (
          <>
            <p>
              <b>{proof.problem}</b> This is not possible from within Apex AP. Somebody with direct access to the database did it, or the storage is damaged. Do not trust the entries from there on.
            </p>
            <p>Tell the people who run your server and your auditor now, and keep a copy of the database as it is.</p>
          </>
        )}
        <p>Checked {sayTime(proof.at)}.</p>
      </div>
    </div>
  );
}
