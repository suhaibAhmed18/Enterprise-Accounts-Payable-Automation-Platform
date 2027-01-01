'use client';
import { Toast } from '@base-ui/react/toast';
import { Check, CircleAlert, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { feel } from '@/lib/phone';
import o from './overlays.module.css';

/** Wraps the app once. Messages appear in the lower right corner and can be reached with F6. */
export function Messages({ children }: { children: ReactNode }) {
  return (
    <Toast.Provider timeout={6000}>
      {children}
      <Toast.Portal>
        <Toast.Viewport className={o.toasts}>
          <List />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  );
}

function List() {
  const { toasts } = Toast.useToastManager();
  return toasts.map((toast) => (
    <Toast.Root key={toast.id} toast={toast} className={o.toast} swipeDirection="right">
      <span className={o.toastMark} aria-hidden="true">
        {toast.type === 'error' ? <CircleAlert size={22} /> : <Check size={22} strokeWidth={3} />}
      </span>
      <div className={o.toastText}>
        <Toast.Title className={o.toastTitle} />
        <Toast.Description />
      </div>
      <div className={o.toastActions}>
        <Toast.Action />
        <Toast.Close aria-label="Close this message">
          <X size={20} />
        </Toast.Close>
      </div>
    </Toast.Root>
  ));
}

interface Extra {
  text?: string;
  undo?: () => void;
}

/** `done` says what just happened, in the words of the button. `failed` says what to do now, and stays until it is closed. */
export function useMessages() {
  const { add, close } = Toast.useToastManager();
  return {
    done: (title: string, { text, undo }: Extra = {}) => {
      feel(12);
      const id: string = add({
        title,
        description: text,
        actionProps: undo && {
          children: 'Undo',
          onClick: () => {
            undo();
            close(id);
          },
        },
      });
    },
    failed: (title: string, text?: string) => {
      feel([18, 50, 18]);
      add({ title, description: text, type: 'error', priority: 'high', timeout: 0 });
    },
  };
}
