'use client';
import { ScrollArea } from '@base-ui/react/scroll-area';
import type { CSSProperties, ReactNode } from 'react';
import p from './panels.module.css';

/** A panel that scrolls by itself, with our own scrollbar in every browser. */
export function Scroll({ label, height, children }: { label: string; height: CSSProperties['height']; children: ReactNode }) {
  return (
    <ScrollArea.Root className={p.scroll} style={{ height }}>
      <ScrollArea.Viewport className={p.scrollView} role="region" aria-label={label}>
        <ScrollArea.Content>{children}</ScrollArea.Content>
      </ScrollArea.Viewport>
      <ScrollArea.Scrollbar className={p.bar}>
        <ScrollArea.Thumb className={p.handle} />
      </ScrollArea.Scrollbar>
      <ScrollArea.Scrollbar orientation="horizontal" className={p.bar}>
        <ScrollArea.Thumb className={p.handle} />
      </ScrollArea.Scrollbar>
      <ScrollArea.Corner className={p.corner} />
    </ScrollArea.Root>
  );
}
