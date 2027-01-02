'use client';
import { INVOICE_STATES, showMoney } from '@apex/shared';
import { Bell, Check, Clock, Forward, Pencil, RotateCcw, X } from 'lucide-react';
import Link from 'next/link';
import { type CSSProperties, type ReactNode, useState } from 'react';
import { api } from '@/lib/api';
import { useSave } from '@/lib/save';
import { useSession } from '@/lib/session';
import { sayAge, useTime } from '@/lib/time';
import { Button, Confirm, Press } from '@/ui';
import { CallForm } from '../call-form';
import { Initials } from '../initials';
import { Accept, AddSupplier, Approve, Ask, ChooseOrder, ChooseSupplier, Give, Reason, SendAgain } from './dialogs';
import s from './invoice.module.css';
import { Journey } from './journey';
import type { Invoice, Problem } from './types';

const refresh = ['invoice', 'invoices', 'stuck', 'approvals', 'suppliers', 'home'];
type Open = 'accept' | 'ask' | 'give' | 'reject' | 'refuse' | 'reopen' | 'approve' | 'pass' | 'supplier' | 'add' | 'order' | 'called' | 'send' | null;

/** The loudest part of the screen: what is wrong, who has it, and what to do. Its color says what kind of trouble it is. */
export function Panel({ v, onEdit }: { v: Invoice; onEdit: () => void }) {
  const [chosen, setChosen] = useState<string | null>(null);
  const p = v.problems.find((x) => x.id === chosen) ?? v.problems[0];
  return p ? <Trouble key={p.id} v={v} p={p} onChoose={setChosen} onEdit={onEdit} /> : <Calm v={v} onEdit={onEdit} />;
}

function Trouble({ v, p, onChoose, onEdit }: { v: Invoice; p: Problem; onChoose: (id: string) => void; onEdit: () => void }) {
  const { me } = useSession();
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);
  const remind = useSave(() => api.post<{ name: string }>(`invoices/${v.id}/problems/${p.id}/remind`), { done: (r) => `Reminder sent to ${r.name}`, refresh: ['invoice'] });
  const confirm = useSave(() => api.post(`suppliers/bank-changes/${v.bankChange?.id}/confirm`), { done: 'Account confirmed', refresh });
  const refuse = useSave(() => api.post(`suppliers/bank-changes/${v.bankChange?.id}/refuse`), { done: 'New account refused', refresh });
  const mine = p.owner.id === me.id;
  const change = v.bankChange;
  const called = change?.state === 'called';
  const second = called && change.calledById !== me.id && change.enteredById !== me.id && v.can.confirmBank;
  const from = v.approval?.steps.find((x) => x.state !== 'done')?.tasks.find((t) => t.state === 'open')?.userId ?? me.id;

  // ------------------------------------------ the most useful step first
  const steps: { label: string; go: () => void }[] = [];
  const add = (when: boolean, label: string, go: () => void) => { if (when) steps.push({ label, go }); };
  const edit = v.can.edit;
  switch (p.kind) {
    case 'unsure': add(edit, 'Compare with the page', onEdit); break;
    case 'missing': add(edit, 'Fill in what is missing', onEdit); break;
    case 'coding': add(edit, 'Choose the accounts', onEdit); break;
    case 'sum': add(edit, 'Correct the numbers', onEdit); add(edit, 'Ask for a corrected invoice', () => setOpen('ask')); break;
    case 'supplier_unknown': add(edit, 'Choose the supplier', () => setOpen('supplier')); add(edit, 'Add as a new supplier', () => setOpen('add')); break;
    case 'order_missing': add(edit, 'Choose the order', () => setOpen('order')); add(p.canAccept, 'No order needed', () => setOpen('accept')); add(p.canWork, 'Ask the supplier', () => setOpen('ask')); break;
    case 'order_unknown': add(edit, 'Choose the order', () => setOpen('order')); add(p.canWork, 'Ask the supplier', () => setOpen('ask')); break;
    case 'duplicate': add(v.can.reject, 'Reject as a duplicate', () => setOpen('reject')); add(p.canAccept, 'Keep both', () => setOpen('accept')); break;
    case 'bank': add(change?.state === 'open' && p.canWork, 'Write down the call', () => setOpen('called')); break;
    case 'approver': add(v.can.pass, 'Choose who decides', () => setOpen('pass')); break;
    case 'export': add(v.can.post, 'Send again', () => setOpen('send')); break;
    case 'supplier_blocked': add(v.can.reject, 'Reject invoice', () => setOpen('reject')); break;
    default:
      add(p.canAccept && mine, 'Accept the difference', () => setOpen('accept'));
      add(p.canWork, 'Ask for a corrected invoice', () => setOpen('ask'));
      add(p.canAccept && !mine, 'Accept the difference', () => setOpen('accept'));
  }
  const twin = p.kind === 'duplicate' ? (p.facts.twin as { id: string } | undefined) : undefined;
  return (
    <section className={`${s.panel} lit`} style={{ '--tone': `var(--${p.tone})` } as CSSProperties} aria-labelledby="trouble">
      <Journey state={v.state} />
      {v.problems.length > 1 && (
        <div className={s.others} role="group" aria-label="Problems of this invoice">
          {v.problems.map((x) => (
            <Press key={x.id} className={s.other} aria-pressed={x.id === p.id} onClick={() => onChoose(x.id)}>{x.name}</Press>
          ))}
        </div>
      )}
      {v.problems.length === 1 && <p className={s.kind}>{p.name}</p>}
      <h2 id="trouble">{p.words.head}</h2>
      <p>{p.words.why}</p>
      {p.words.compare && (
        <table className={s.compare}>
          <caption className="hidden-text">What differs</caption>
          <thead><tr><td /><th scope="col">{p.words.compare.left}</th><th scope="col">{p.words.compare.right}</th></tr></thead>
          <tbody>{p.words.compare.rows.map(([label, left, right]) => <tr key={label}><th scope="row">{label}</th><td>{left}</td><td>{right}</td></tr>)}</tbody>
        </table>
      )}
      {twin && <Link className={s.link} href={`/invoices/${twin.id}`}>Open the other invoice</Link>}
      {called && <p>{change.calledBy} called {change.calledNumber} and spoke to {change.calledPerson}. {second ? 'Confirm it only if you are convinced.' : 'Now a second person has to confirm it.'}</p>}
      <div className={s.who}>
        {p.owner.id && <Initials name={mine ? me.name : p.owner.name} />}
        <div>
        <h3>{mine ? 'You have' : `${p.owner.name} ${p.owner.id ? 'has' : 'should have'}`} had it for {sayAge(p.since)}</h3>
        <p>{p.words.next}</p>
        </div>
      </div>
      <Acts solve={[
        second && (
          <Confirm key="confirm" tone="coral" trigger={<Button look="main" busy={confirm.busy}>Confirm the new account</Button>} title={`Confirm the account ending ${change.last4}?`} confirm="Confirm the new account" onConfirm={() => void confirm.save()}>
            <p>From now on, invoices of {v.supplierName} with this account pass. You are the second person, so your name stands behind it.</p>
          </Confirm>
        ),
        ...steps.map((x, i) => <Button key={x.label} look={i === 0 && !second ? 'main' : 'plain'} onClick={x.go}>{x.label}</Button>),
        p.kind === 'bank' && change && change.state !== 'refused' && p.canWork && (
          <Confirm key="refuse" tone="coral" danger trigger={<Button busy={refuse.busy}>Refuse the new account</Button>} title="Refuse the new account?" confirm="Refuse the new account" cancel="Keep checking" onConfirm={() => void refuse.save()}>
            <p>{v.supplierName} keeps the account on file. This invoice stays on hold until you reject it.</p>
          </Confirm>
        ),
      ]} other={[
        !mine && p.owner.id && p.canWork && <Button key="remind" icon={<Bell size={18} />} busy={remind.busy} onClick={() => void remind.save()}>Remind {p.owner.name.split(' ')[0]}</Button>,
        p.canWork && !['approver', 'export'].includes(p.kind) && <Button key="give" icon={<Forward size={18} />} onClick={() => setOpen('give')}>Pass it on</Button>,
        edit && !['unsure', 'missing', 'coding', 'sum'].includes(p.kind) && <Button key="edit" icon={<Pencil size={18} />} onClick={onEdit}>Correct it</Button>,
        v.can.reject && !['duplicate', 'supplier_blocked'].includes(p.kind) && <Button key="reject" icon={<X size={18} />} onClick={() => setOpen('reject')}>Reject it</Button>,
      ]} />
      {open === 'accept' && <Accept v={v} problem={p} tone={p.tone} onClose={close} />}
      {open === 'ask' && <Ask v={v} problem={p} tone={p.tone} onClose={close} />}
      {open === 'give' && <Give v={v} problem={p} tone={p.tone} onClose={close} />}
      {open === 'pass' && <Give v={v} problem={p} from={from} tone={p.tone} onClose={close} />}
      {open === 'reject' && <Reason v={v} what="reject" tone={p.tone} onClose={close} />}
      {open === 'supplier' && <ChooseSupplier v={v} problem={p} tone={p.tone} onClose={close} />}
      {open === 'add' && <AddSupplier v={v} tone={p.tone} onClose={close} />}
      {open === 'order' && <ChooseOrder v={v} tone={p.tone} onClose={close} />}
      {open === 'called' && change && <CallForm name={v.supplierName ?? 'the supplier'} phone={v.supplierPhone} change={change} onClose={close} />}
      {open === 'send' && <SendAgain v={v} problem={p} tone={p.tone} onClose={close} />}
    </section>
  );
}

/**
 * Everything that can be done. First what solves it, the most useful step as a solid block. Below, smaller, what is done with any invoice.
 * On a phone the first step stands at the thumb and stays there.
 */
function Acts({ solve, other, first = 1 }: { solve: ReactNode[]; other: ReactNode[]; /** How many of the first ones stay at the thumb. */ first?: number }) {
  const [steps, rest] = [solve.filter(Boolean), other.filter(Boolean)];
  if (!steps.length && !rest.length) return null;
  return (
    <div className={s.acts}>
      {first > 0 && steps.length > 0 && <div className={s.lead}>{steps.slice(0, first)}</div>}
      {steps.length > first && <div className={s.more}>{steps.slice(first)}</div>}
      {rest.length > 0 && <div className={s.rest}>{rest}</div>}
    </div>
  );
}

const WAITING = { reading: ['This invoice is being read.', 'It takes a few seconds. This page follows by itself.'], checks: ['This invoice is being checked.', ''], posting: ['Approved, and on its way.', 'It is sent to the ERP. You will see its number there as soon as it is posted.'] } as const;

/** Nothing is wrong: who decides, or how it ended. */
function Calm({ v, onEdit }: { v: Invoice; onEdit: () => void }) {
  const { me } = useSession();
  const sayTime = useTime();
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);
  const amount = v.total ? showMoney(v.total, v.currency) : '';
  const decider = v.approval?.steps.find((x) => x.state === 'open')?.tasks.filter((t) => t.state === 'open') ?? [];
  const head =
    v.state === 'approval' ? (v.can.decide ? `${v.supplierName} asks for ${amount}.` : `Waiting for ${decider.map((t) => t.name).join(decider.length === 2 ? ' and ' : ', ') || 'approval'}.`)
    : v.state === 'posted' ? `Posted as ${v.erpNumber ?? 'done'}.`
    : v.state === 'rejected' ? 'This invoice was rejected.'
    : WAITING[v.state as 'reading'][0];
  return (
    <section className={`${s.panel} ${s.calm}`} aria-labelledby="calm">
      <Journey state={v.state} />
      <p className={s.kind}>{INVOICE_STATES[v.state]}</p>
      <h2 id="calm">{head}</h2>
      {v.state === 'approval' && <p>Everything was checked: the math, the sales tax, {v.orderFound ? `order ${v.orderFound}, ` : ''}the bank details, and whether it was sent before.{v.solved.some((x) => x.state === 'accepted') ? ' A difference was accepted, see below.' : ''}</p>}
      {v.state === 'posted' && v.postedAt && <p>{sayTime(v.postedAt)}</p>}
      {v.state === 'rejected' && <p>{v.endedReason}</p>}
      {(v.state === 'reading' || v.state === 'checks' || v.state === 'posting') && <p>{v.state === 'posting' && !v.erpKind ? 'This company is not connected to an ERP. Another system can fetch the invoice, or an administrator connects the company.' : WAITING[v.state][1]}</p>}
      {v.solved.filter((x) => x.state === 'accepted').map((x) => (
        <div key={x.id} className={`${s.accepted} lit`}>
          <b>{x.words.head}</b>
          <p>{x.ended?.by} accepted it: {x.ended?.reason}</p>
        </div>
      ))}
      {v.approval && (
        <ol className={s.steps}>
          {v.approval.steps.map((step) => (
            <li key={step.id}>
              <h3>{step.name}{step.tasks.length > 1 && step.state !== 'done' ? (step.need === 'all' ? ', everybody' : ', whoever is first') : ''}</h3>
              {step.tasks.map((t) => (
                <p key={t.id} className={s.task}>
                  {t.state === 'approved' ? <Check size={18} strokeWidth={3} aria-hidden="true" /> : t.state === 'rejected' ? <X size={18} strokeWidth={3} aria-hidden="true" /> : <Clock size={18} aria-hidden="true" />}
                  <span>
                    {t.userId === me.id ? 'You' : t.name}{t.insteadOf ? `, instead of ${t.insteadOf}` : ''}: {{ open: 'not decided yet', approved: 'approved', rejected: 'rejected', passed: 'passed it on' }[t.state]}{t.decidedAt ? `, ${sayTime(t.decidedAt)}` : ''}
                    {t.comment && <em>{t.comment}</em>}
                  </span>
                </p>
              ))}
              {!step.tasks.length && <p className={s.task}><Clock size={18} aria-hidden="true" /> <span>Comes next</span></p>}
            </li>
          ))}
        </ol>
      )}
      <Acts
        first={v.can.decide ? 2 : 0}
        solve={[
          v.can.decide && <Button key="approve" look="main" onClick={() => setOpen('approve')}>Approve {amount}</Button>,
          v.can.decide && <Button key="refuse" onClick={() => setOpen('refuse')}>Reject invoice</Button>,
        ]}
        other={[
          v.state === 'approval' && v.can.pass && <Button key="pass" icon={<Forward size={18} />} onClick={() => setOpen('pass')}>Pass it on</Button>,
          v.can.edit && <Button key="edit" icon={<Pencil size={18} />} onClick={onEdit}>Correct it</Button>,
          v.can.reject && !v.can.decide && <Button key="reject" icon={<X size={18} />} onClick={() => setOpen('reject')}>Reject it</Button>,
          v.can.reopen && <Button key="reopen" icon={<RotateCcw size={18} />} onClick={() => setOpen('reopen')}>Open again</Button>,
        ]}
      />
      {open === 'approve' && <Approve v={v} onClose={close} />}
      {open === 'refuse' && <Reason v={v} what="refuse" onClose={close} />}
      {open === 'reject' && <Reason v={v} what="reject" onClose={close} />}
      {open === 'reopen' && <Reason v={v} what="reopen" onClose={close} />}
      {open === 'pass' && <Give v={v} from={decider.find((t) => t.userId === me.id)?.userId ?? decider[0]?.userId ?? me.id} onClose={close} />}
    </section>
  );
}
