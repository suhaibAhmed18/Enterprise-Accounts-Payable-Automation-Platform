'use client';
import { SlidersHorizontal } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Button, Dialog } from '@/ui';
import s from './filters.module.css';

interface Props {
  /** The one that people use most. It always stands on the page. */
  find: ReactNode;
  /** The others. On a phone they wait behind a button, so that the list begins on the first screen. */
  children: ReactNode;
  /** How many of the others are in use. */
  set?: number;
}

export function Filters({ find, children, set = 0 }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <div className={s.filters}>
      <div className={s.find}>{find}</div>
      <div className={s.rest}>{children}</div>
      <div className={s.more}>
        <Button icon={<SlidersHorizontal size={20} />} aria-haspopup="dialog" onClick={() => setOpen(true)}>Filter{set > 0 && ` ${set}`}</Button>
      </div>
      <Dialog open={open} onOpenChange={setOpen} title="Filter" actions={<Button look="main" onClick={() => setOpen(false)}>Show the list</Button>}>{children}</Dialog>
    </div>
  );
}
