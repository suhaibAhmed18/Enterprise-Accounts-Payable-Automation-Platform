'use client';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useSave } from '@/lib/save';
import { useSession } from '@/lib/session';
import { useTime } from '@/lib/time';
import { CallForm } from '@/parts/call-form';
import list from '@/parts/list.module.css';
import { Facts, Failed, Flag, Loading } from '@/parts/page';
import { Button, Confirm } from '@/ui';
import { BankForm, BlockForm, CompanyAccount, SupplierForm, unblock } from './forms';
import type { BankChange, Supplier } from './types';

const refresh = ['suppliers', 'supplier', 'invoice', 'invoices', 'stuck'];

export function SupplierPanel({ id }: { id: string }) {
  const { me, can } = useSession();
  const sayTime = useTime();
  const supplier = useQuery({ queryKey: ['supplier', id], queryFn: () => api.get<Supplier>(`suppliers/${id}`) });
  const [open, setOpen] = useState<'edit' | 'block' | 'bank' | { call: BankChange } | { company: { id: string; name: string } } | null>(null);
  const free = useSave(() => unblock(supplier.data!), { done: `${supplier.data?.name} is no longer blocked`, refresh });
  const s = supplier.data;
  if (supplier.isError) return <div className={list.panel}><Failed error={supplier.error} again={() => void supplier.refetch()} /></div>;
  if (!s) return <div className={list.panel}><Loading what="the supplier" /></div>;
  const may = can('suppliers.edit');
  const decides = can('suppliers.confirm');
  const close = () => setOpen(null);
  const waiting = s.bankChanges.filter((b) => b.state === 'open' || b.state === 'called');
  const past = s.bankChanges.filter((b) => b.state === 'confirmed' || b.state === 'refused');
  const companies = me.companies.map((c) => ({ ...c, now: s.companies.find((x) => x.companyId === c.id) }));
  return (
    <div className={list.panel}>
      {s.blockedReason && <p className={`${list.notice} lit`}><b>Blocked.</b> {s.blockedReason}</p>}
      {waiting.map((b) => <Waiting key={b.id} supplier={s} change={b} onCall={() => setOpen({ call: b })} />)}
      <Facts items={[
        ['Email address', s.email], ['Phone', s.phone],
        ['Address', s.street || s.city ? <>{s.street && <div>{s.street}</div>}<div>{[[s.city, s.state].filter(Boolean).join(', '), s.zip].filter(Boolean).join(' ')}</div></> : null],
        ['Tax ID', s.taxIdLast4 && `ends ${s.taxIdLast4}`], ['Days to pay', s.termsDays], ['Orders', s.ordersNotNeeded ? 'Not needed' : 'Needed as the company says'],
      ]} />
      {(may || decides) && (
        <div className="row">
          {may && <Button look="main" onClick={() => setOpen('edit')}>Edit</Button>}
          {may && <Button onClick={() => setOpen('bank')}>Enter a new account</Button>}
          {may && decides && (s.blockedReason ? <Button busy={free.busy} onClick={() => void free.save()}>Unblock</Button> : <Button look="danger" onClick={() => setOpen('block')}>Block</Button>)}
        </div>
      )}
      <div className={list.parts}>
        <section>
          <h2>Bank accounts</h2>
          {s.bankAccounts.length ? (
            <ul className={list.entries}>
              {s.bankAccounts.map((b) => <li key={b.id}><div><b>{b.bankName ?? 'Account'}, ends {b.last4}</b><span>Confirmed {sayTime(b.confirmedAt, 'day')}{b.confirmedBy && ` by ${b.confirmedBy}`}</span></div><Flag tone={b.active ? 'done' : 'off'}>{b.active ? 'In use' : 'Not used any more'}</Flag></li>)}
            </ul>
          ) : <p className={list.nothing}>None was confirmed yet.</p>}
          {past.length > 0 && (
            <>
              <h3>Earlier checks</h3>
              <ul className={list.entries}>
                {past.map((b) => <li key={b.id}><div><b>Ends {b.last4}</b><span>{b.calledBy ? `${b.calledBy} spoke to ${b.calledPerson}. ` : ''}{b.decidedBy ? `${b.state === 'confirmed' ? 'Confirmed' : 'Refused'} by ${b.decidedBy}` : b.state === 'confirmed' ? 'Confirmed' : 'Refused'}{b.decidedAt && `, ${sayTime(b.decidedAt, 'day')}`}{b.note && `. ${b.note}`}</span></div></li>)}
              </ul>
            </>
          )}
        </section>
        <section>
          <h2>In your companies</h2>
          <ul className={list.entries}>
            {companies.map((c) => (
              <li key={c.id}>
                <div><b>{c.name}</b><span>{[c.now?.erpNumber && `number ${c.now.erpNumber}`, c.now?.accountNumber ? `usually on ${c.now.accountNumber} ${c.now.accountName}` : 'no usual account', c.now?.costCenterName].filter(Boolean).join(', ')}</span></div>
                {can('suppliers.edit', c.id) && <Button look="quiet" aria-label={`Change the usual account in ${c.name}`} onClick={() => setOpen({ company: c })}>Change</Button>}
              </li>
            ))}
          </ul>
        </section>
      </div>
      {open === 'edit' && <SupplierForm supplier={s} onClose={close} />}
      {open === 'block' && <BlockForm supplier={s} onClose={close} />}
      {open === 'bank' && <BankForm supplier={s} onClose={close} />}
      {typeof open === 'object' && open && 'call' in open && <CallForm name={s.name} phone={s.phone} change={open.call} onClose={close} />}
      {typeof open === 'object' && open && 'company' in open && <CompanyAccount supplier={s} company={open.company} onClose={close} />}
    </div>
  );
}

/** A new account that two people still have to look at. */
function Waiting({ supplier: s, change: b, onCall }: { supplier: Supplier; change: BankChange; onCall: () => void }) {
  const { me, can } = useSession();
  const sayTime = useTime();
  const confirm = useSave(() => api.post(`suppliers/bank-changes/${b.id}/confirm`), { done: 'Account confirmed', refresh });
  const refuse = useSave(() => api.post(`suppliers/bank-changes/${b.id}/refuse`), { done: 'New account refused', refresh });
  const second = b.state === 'called' && b.calledById !== me.id && b.enteredById !== me.id && can('suppliers.confirm');
  return (
    <div className={`${list.alarm} lit`}>
      <h2>New account ending {b.last4}</h2>
      <p>
        {b.invoiceId ? <>It stood on <Link href={`/invoices/${b.invoiceId}`}>invoice {b.invoiceNumber ?? 'without a number'}</Link></> : `${b.enteredBy ?? 'Somebody'} entered it`} on {sayTime(b.openedAt, 'day')}.{' '}
        {b.state === 'called' ? `${b.calledBy} called ${b.calledNumber} and spoke to ${b.calledPerson}. ${second ? 'Confirm it only if you are convinced.' : 'Now a second person has to confirm it.'}` : 'Somebody has to call the supplier, on a number that you already had.'}
      </p>
      <div className="row">
        {second && <Confirm tone="coral" trigger={<Button look="main" busy={confirm.busy}>Confirm the new account</Button>} title={`Confirm the account ending ${b.last4}?`} confirm="Confirm the new account" onConfirm={() => void confirm.save()}><p>From now on, invoices of {s.name} with this account pass. You are the second person, so your name stands behind it.</p></Confirm>}
        {can('suppliers.edit') && <Button look={second ? 'plain' : 'main'} onClick={onCall}>{b.state === 'called' ? 'Write down another call' : 'Write down the call'}</Button>}
        {can('suppliers.edit') && <Confirm tone="coral" danger trigger={<Button busy={refuse.busy}>Refuse it</Button>} title="Refuse the new account?" confirm="Refuse the new account" cancel="Keep checking" onConfirm={() => void refuse.save()}><p>{s.name} keeps the account on file. Invoices that name the new one stay on hold.</p></Confirm>}
      </div>
    </div>
  );
}
