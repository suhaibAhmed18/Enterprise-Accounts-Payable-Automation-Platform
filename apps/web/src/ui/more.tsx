'use client';
import { Collapsible } from '@base-ui/react/collapsible';
import { ChevronDown } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import s from './controls.module.css';

interface Props {
  label: string;
  /** It starts open when something in it is already in use. */
  open?: boolean;
  /** Something in it is wrong, so it opens by itself. */
  wrong?: boolean;
  children: ReactNode;
}

/** What few people need, one press further. */
export function More({ label, open: first = false, wrong = false, children }: Props) {
  const [open, setOpen] = useState(first);
  const [was, setWas] = useState(wrong);
  if (was !== wrong) { setWas(wrong); if (wrong) setOpen(true); }
  return (
    <Collapsible.Root open={open} onOpenChange={setOpen} className={s.extra}>
      <Collapsible.Trigger className={s.extraHead}>
        {label} <ChevronDown size={20} aria-hidden="true" />
      </Collapsible.Trigger>
      <Collapsible.Panel className={s.extraBody}>
        <div className="stack">{children}</div>
      </Collapsible.Panel>
    </Collapsible.Root>
  );
}
