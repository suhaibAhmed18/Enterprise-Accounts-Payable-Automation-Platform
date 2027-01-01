'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useSave } from '@/lib/save';
import { TextArea, TextField } from '@/ui';
import { FormDialog } from './form';

/** What the supplier said on the phone about a new bank account. */
export function CallForm({ name, phone, change, onClose }: { name: string; phone: string | null; change: { id: string; last4: string }; onClose: () => void }) {
  const [number, setNumber] = useState(phone ?? '');
  const [person, setPerson] = useState('');
  const [note, setNote] = useState('');
  const { save, busy, fields } = useSave(() => api.post(`suppliers/bank-changes/${change.id}/called`, { number, person, note }), { done: 'Call written down. Now a second person confirms it', then: onClose, refresh: ['suppliers', 'supplier', 'invoice', 'invoices', 'stuck'] });
  return (
    <FormDialog title={`What did ${name} say?`} tone="coral" main="Save what they said" busy={busy} fields={fields} onSend={() => void save()} onClose={onClose}>
      <p><b>Only save this if they confirmed the account ending {change.last4}.</b> If they did not, refuse it.</p>
      <TextField label="Number you called" value={number} onChange={setNumber} error={fields.number} inputMode="tel" hint="From your records or the website of the supplier. Never from the invoice or an email about the change." />
      <TextField label="Who you spoke to" value={person} onChange={setPerson} error={fields.person} placeholder="Jean Miller, accounting" hint="Kept with the number, your name and the time, as proof of this call. The call itself is not recorded." />
      <TextArea label="Note" optional value={note} onChange={setNote} />
    </FormDialog>
  );
}
