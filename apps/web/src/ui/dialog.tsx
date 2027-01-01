'use client';
import { AlertDialog } from '@base-ui/react/alert-dialog';
import { Dialog as Base } from '@base-ui/react/dialog';
import { X } from 'lucide-react';
import { type CSSProperties, type ReactElement, type ReactNode, useState } from 'react';
import { Button } from './button';
import o from './overlays.module.css';
import { HoldButton } from './press';

/** The color of the top tells what kind of trouble it is about. Leave it out when there is none. */
export type Tone = 'sun' | 'coral' | 'sky';
const paint = (tone?: Tone) => (tone ? ({ '--tone': `var(--${tone})` } as CSSProperties) : undefined);

interface DialogProps {
  trigger?: ReactElement;
  title: string;
  tone?: Tone;
  children: ReactNode;
  /** Buttons at the bottom, the main one first. */
  actions: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function Dialog({ trigger, title, tone, children, actions, open, onOpenChange }: DialogProps) {
  return (
    <Base.Root open={open} onOpenChange={onOpenChange}>
      {trigger && <Base.Trigger render={trigger} />}
      <Base.Portal>
        <Base.Backdrop className={o.backdrop} />
        <Base.Viewport className={o.viewport}>
          <Base.Popup className={o.dialog} style={paint(tone)}>
            <div className={tone ? `${o.dialogHead} lit` : o.dialogHead}>
              <Base.Title>{title}</Base.Title>
              <Base.Close className={o.close} aria-label="Close">
                <X size={24} />
              </Base.Close>
            </div>
            <div className={o.dialogBody}>{children}</div>
            <div className={o.dialogActions}>{actions}</div>
          </Base.Popup>
        </Base.Viewport>
      </Base.Portal>
    </Base.Root>
  );
}

interface ConfirmProps {
  trigger: ReactElement;
  title: string;
  /** What happens, and whether it can be undone. */
  children: ReactNode;
  /** The same words as the button that opened it. */
  confirm: string;
  cancel?: string;
  danger?: boolean;
  /** For what nobody can bring back: the button has to be held. */
  hold?: boolean;
  tone?: Tone;
  onConfirm: () => void;
}

/** Before something that is hard to undo. Unlike a dialog, a click beside it does not close it. */
export function Confirm({ trigger, title, children, confirm, cancel = 'Cancel', danger, hold, tone, onConfirm }: ConfirmProps) {
  const [open, setOpen] = useState(false);
  return (
    <AlertDialog.Root open={open} onOpenChange={setOpen}>
      <AlertDialog.Trigger render={trigger} />
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className={o.backdrop} />
        <AlertDialog.Viewport className={o.viewport}>
          <AlertDialog.Popup className={o.dialog} style={paint(tone)}>
            <div className={tone ? `${o.dialogHead} lit` : o.dialogHead}>
              <AlertDialog.Title>{title}</AlertDialog.Title>
            </div>
            <AlertDialog.Description className={o.dialogBody} render={<div />}>
              {children}
            </AlertDialog.Description>
            <div className={o.dialogActions}>
              {hold ? (
                <HoldButton onDone={() => { setOpen(false); onConfirm(); }}>{confirm}</HoldButton>
              ) : (
                <AlertDialog.Close render={<Button look={danger ? 'danger' : 'main'} />} onClick={onConfirm}>
                  {confirm}
                </AlertDialog.Close>
              )}
              <AlertDialog.Close render={<Button />}>{cancel}</AlertDialog.Close>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Viewport>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
