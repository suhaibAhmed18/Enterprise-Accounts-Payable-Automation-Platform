'use client';
import { Dialog as Base } from '@base-ui/react/dialog';
import { type Page, type Permission, showMoney } from '@apex/shared';
import { useQuery } from '@tanstack/react-query';
import { CornerDownLeft, Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { api, query } from '@/lib/api';
import { isDark, setLook, useLook } from '@/lib/look';
import { opened } from '@/lib/recent';
import { useSession } from '@/lib/session';
import s from './palette.module.css';

interface Entry { id: string; kind: string; label: string; note?: string; go: () => void }
const top = <T,>(path: string, search: string) => api.get<Page<T>>(`${path}${query({ search, size: 5, ...(path === 'invoices' ? { sort: 'received' } : {}) })}`).then((r) => r.rows);

/** One field for everything: an invoice, a supplier, an order, a page, or something to do. Opens with Ctrl and K. */
export function Palette({ open, onOpenChange, places }: { open: boolean; onOpenChange: (open: boolean) => void; places: { href: string; label: string }[] }) {
  return (
    <Base.Root open={open} onOpenChange={onOpenChange}>
      <Base.Portal>
        <Base.Backdrop className={s.behind} />
        <Base.Viewport className={s.around}>
          <Base.Popup className={s.box}>
            <Base.Title className="hidden-text">Find or do something</Base.Title>
            <Inside places={places} close={() => onOpenChange(false)} />
          </Base.Popup>
        </Base.Viewport>
      </Base.Portal>
    </Base.Root>
  );
}

function Inside({ places, close }: { places: { href: string; label: string }[]; close: () => void }) {
  const { can } = useSession();
  const router = useRouter();
  const look = useLook();
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  const [text, setText] = useState('');
  const [asked, setAsked] = useState('');
  const [at, setAt] = useState(0);
  useEffect(() => { const t = setTimeout(() => setAsked(text.trim()), 160); return () => clearTimeout(t); }, [text]);
  const wide = asked.length >= 2;
  const ask = <T,>(path: string, need: Permission) => ({ queryKey: ['palette', path, asked], queryFn: () => top<T>(path, asked), enabled: wide && can(need), staleTime: 30_000 });
  const invoices = useQuery(ask<{ id: string; number: string | null; supplierName: string | null; total: string | null; currency: string }>('invoices', 'invoices.view'));
  const suppliers = useQuery(ask<{ id: string; name: string; city: string | null }>('suppliers', 'suppliers.view'));
  const orders = useQuery(ask<{ id: string; number: string; supplierName: string }>('orders', 'orders.view'));

  const to = (href: string) => () => { close(); router.push(href); };
  const words = text.trim().toLowerCase();
  const fits = (label: string) => words.split(/\s+/).every((w) => label.toLowerCase().includes(w));
  const actions: Entry[] = [
    ...(can('invoices.edit') ? [{ id: 'add', kind: 'Do', label: 'Add invoices', go: to('/invoices?add=yes') }] : []),
    { id: 'look', kind: 'Do', label: isDark(look) ? 'Use light colors' : 'Use dark colors', go: () => { close(); setLook(isDark(look) ? 'light' : 'dark'); } },
    { id: 'away', kind: 'Do', label: 'Say when I am away', go: to('/account') },
  ];
  const [before] = useState(opened);
  const entries: Entry[] = [
    ...(words ? [] : before.map((o) => ({ id: o.id, kind: 'Opened', label: o.label, note: o.note, go: to(`/invoices/${o.id}`) }))),
    ...(wide ? (invoices.data ?? []).map((i) => ({ id: i.id, kind: 'Invoice', label: `${i.supplierName ?? 'Unknown supplier'} ${i.number ?? ''}`.trim(), note: i.total ? showMoney(i.total, i.currency) : undefined, go: to(`/invoices/${i.id}`) })) : []),
    ...(wide ? (suppliers.data ?? []).map((x) => ({ id: x.id, kind: 'Supplier', label: x.name, note: x.city ?? undefined, go: to(`/suppliers${query({ search: x.name })}`) })) : []),
    ...(wide ? (orders.data ?? []).map((o) => ({ id: o.id, kind: 'Order', label: o.number, note: o.supplierName, go: to(`/orders${query({ search: o.number, state: 'all' })}`) })) : []),
    ...places.filter((p) => fits(p.label)).map((p) => ({ id: p.href, kind: 'Page', label: p.label, go: to(p.href) })),
    ...actions.filter((a) => fits(a.label)),
  ];
  const now = Math.min(at, Math.max(0, entries.length - 1));
  const busy = text.trim() !== asked || invoices.isFetching || suppliers.isFetching || orders.isFetching;
  const key = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (step && entries.length) {
      e.preventDefault();
      const next = (now + step + entries.length) % entries.length;
      setAt(next);
      list.current?.children[next]?.scrollIntoView({ block: 'nearest' });
    }
    if (e.key === 'Enter') { e.preventDefault(); entries[now]?.go(); }
  };
  return (
    <>
      <div className={s.field}>
        <Search size={24} aria-hidden="true" />
        {/* A field without a label and a frame exists only here. It is drawn completely by us. */}
        {/* eslint-disable-next-line no-restricted-syntax */}
        <input autoFocus role="combobox" aria-expanded="true" aria-controls={`${id}-list`} aria-activedescendant={entries[now] ? `${id}-${entries[now].id}` : undefined} aria-label="Find an invoice, a supplier, an order or a page" placeholder="Invoice, supplier, order or page" value={text} onChange={(e) => { setText(e.target.value); setAt(0); }} onKeyDown={key} autoComplete="off" spellCheck={false} enterKeyHint="go" />
      </div>
      <ul ref={list} id={`${id}-list`} role="listbox" aria-label="Found" className={s.list}>
        {entries.map((e, i) => (
          // The keyboard works from the field. A press with the mouse or a finger comes here.
          <li key={e.id} id={`${id}-${e.id}`} role="option" aria-selected={i === now} onPointerMove={() => setAt(i)} onClick={e.go}>
            <span>{e.kind}</span>
            <b>{e.label}</b>
            {e.note && <em>{e.note}</em>}
            <CornerDownLeft size={18} aria-hidden="true" />
          </li>
        ))}
      </ul>
      {!entries.length && <p className={s.none} role="status">{busy ? 'Looking for it' : 'Nothing found. Try a part of the name or the number.'}</p>}
    </>
  );
}
