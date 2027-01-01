'use client';
import { type FormEvent, type ReactNode, useEffect, useId, useRef } from 'react';
import { Button, Dialog, type Tone } from '@/ui';

interface Props {
  title: string;
  tone?: Tone;
  /** What the main button does, in its own words. */
  main: string;
  busy: boolean;
  danger?: boolean;
  /** What the server found wrong, by field. */
  fields?: Record<string, string>;
  onSend: () => void;
  onClose: () => void;
  children: ReactNode;
}

/** A dialog with a form in it. The main button sends the form, so that Enter works too. */
export function FormDialog({ title, tone, main, busy, danger, fields, onSend, onClose, children }: Props) {
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const sent = useRef(false);
  // The button stands at the end of a long form, and what is wrong may be far above it. Only right after sending:
  // while somebody types, the cursor stays where it is.
  useEffect(() => {
    if (!sent.current || !fields || !Object.keys(fields).length) return;
    sent.current = false;
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  });
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()} title={title} tone={tone} actions={<><Button look={danger ? 'danger' : 'main'} type="submit" form={id} busy={busy}>{main}</Button><Button onClick={onClose}>Cancel</Button></>}>
      <form id={id} ref={form} className="stack" noValidate onSubmit={(e: FormEvent) => { e.preventDefault(); sent.current = true; onSend(); }}>{children}</form>
    </Dialog>
  );
}
