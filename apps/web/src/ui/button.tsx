'use client';
import { Button as Base } from '@base-ui/react/button';
import type { ComponentProps, ReactNode } from 'react';
import { cx } from '@/lib/cx';
import s from './controls.module.css';
import { Tip } from './tip';

interface ButtonProps extends Omit<ComponentProps<typeof Base>, 'className' | 'style'> {
  /** `main` is the one most important action of a page or dialog. */
  look?: 'main' | 'plain' | 'quiet' | 'danger';
  icon?: ReactNode;
  /** Keeps its place and the focus while something is running, but cannot be pressed twice. */
  busy?: boolean;
}

export function Button({ look = 'plain', icon, busy, disabled, children, ...rest }: ButtonProps) {
  return (
    <Base
      type="button"
      {...rest}
      className={cx(s.button, s[look])}
      disabled={disabled || busy}
      focusableWhenDisabled={busy}
      aria-busy={busy || undefined}
    >
      {busy ? (
        <span className={s.busy} aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
      ) : (
        icon
      )}
      {children}
    </Base>
  );
}

interface IconButtonProps extends Omit<ButtonProps, 'children' | 'icon' | 'busy'> {
  /** Says what the button does, as a tooltip and for screen readers. */
  label: string;
  icon: ReactNode;
}

export function IconButton({ label, icon, look = 'plain', ...rest }: IconButtonProps) {
  return (
    <Tip text={label}>
      <Base type="button" {...rest} aria-label={label} className={cx(s.button, s[look], s.iconOnly)}>
        {icon}
      </Base>
    </Tip>
  );
}

/** A button that is part of something larger, such as a row of a list, and takes its look from there. The caller must style hover and focus. */
export function Press({ className, ...rest }: ComponentProps<typeof Base>) {
  return <Base type="button" {...rest} className={className} />;
}
