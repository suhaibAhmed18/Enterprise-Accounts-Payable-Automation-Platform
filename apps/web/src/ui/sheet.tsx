'use client';
import { Dialog as Base } from '@base-ui/react/dialog';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import o from './overlays.module.css';

/** Rises from the bottom of a phone, in the color of the navigation. */
export function Sheet({ title, open, onOpenChange, children }: { title: string; open: boolean; onOpenChange: (open: boolean) => void; children: ReactNode }) {
  return (
    <Base.Root open={open} onOpenChange={onOpenChange}>
      <Base.Portal>
        <Base.Backdrop className={o.backdrop} />
        <Base.Viewport className={o.viewport}>
          <Base.Popup className={`${o.dialog} ${o.menuSheet} lit`}>
            <div className={o.dialogHead}>
              <Base.Title>{title}</Base.Title>
              <Base.Close className={o.close} aria-label="Close">
                <X size={24} />
              </Base.Close>
            </div>
            {children}
          </Base.Popup>
        </Base.Viewport>
      </Base.Portal>
    </Base.Root>
  );
}
