'use client';
import { Field } from '@base-ui/react/field';
import { CircleAlert, Eye, EyeOff, Search, X } from 'lucide-react';
import { type ComponentProps, type ReactNode, useRef, useState } from 'react';
import s from './controls.module.css';

export interface FieldProps {
  label: string;
  hint?: ReactNode;
  /** What is wrong and how to fix it. Shown in place of the hint. */
  error?: string;
  optional?: boolean;
  disabled?: boolean;
}

const Optional = () => <span> (optional)</span>;

/** Label on top, the control, and below it the hint or what is wrong. */
export function Frame({
  label,
  hint,
  error,
  optional,
  disabled,
  children,
  ownLabel,
}: FieldProps & { children: ReactNode; /** For controls that bring their own label part. */ ownLabel?: boolean }) {
  return (
    <Field.Root className={s.field} invalid={Boolean(error)} disabled={disabled}>
      {!ownLabel && (
        <Field.Label className={s.label}>
          {label}
          {optional && <Optional />}
        </Field.Label>
      )}
      {children}
      {error ? (
        <Field.Error match className={s.error}>
          <CircleAlert size={18} aria-hidden="true" />
          {error}
        </Field.Error>
      ) : (
        hint && <Field.Description className={s.hint}>{hint}</Field.Description>
      )}
    </Field.Root>
  );
}

type Typed = Pick<ComponentProps<typeof Field.Control>, 'placeholder' | 'autoComplete' | 'inputMode' | 'name' | 'onBlur'>;
interface TextProps extends FieldProps, Typed {
  value: string;
  onChange: (value: string) => void;
}

const split = ({ label, hint, error, optional, disabled, ...rest }: TextProps) => ({
  frame: { label, hint, error, optional, disabled },
  rest,
});

export function TextField(props: TextProps) {
  const { frame, rest } = split(props);
  const { onChange, ...input } = rest;
  return (
    <Frame {...frame}>
      <div className={s.box}>
        <Field.Control {...input} type="text" onValueChange={onChange} />
      </div>
    </Frame>
  );
}

export function TextArea(props: TextProps) {
  const { frame, rest } = split(props);
  const { onChange, ...input } = rest;
  return (
    <Frame {...frame}>
      <div className={s.box}>
        <Field.Control {...input} render={<textarea rows={4} />} onValueChange={onChange} />
      </div>
    </Frame>
  );
}

export function PasswordField(props: TextProps) {
  const { frame, rest } = split(props);
  const { onChange, ...input } = rest;
  const [shown, setShown] = useState(false);
  return (
    <Frame {...frame}>
      <div className={s.box}>
        <Field.Control {...input} type={shown ? 'text' : 'password'} spellCheck={false} onValueChange={onChange} />
        <button
          type="button"
          className={s.inside}
          disabled={frame.disabled}
          aria-label="Show password"
          aria-pressed={shown}
          onClick={() => setShown(!shown)}
        >
          {shown ? <EyeOff size={20} /> : <Eye size={20} />}
        </button>
      </div>
    </Frame>
  );
}

export function SearchField(props: TextProps) {
  const { frame, rest } = split(props);
  const { onChange, ...input } = rest;
  const box = useRef<HTMLDivElement>(null);
  return (
    <Frame {...frame}>
      <div className={s.box} ref={box}>
        <span className={s.glyph} aria-hidden="true">
          <Search size={20} />
        </span>
        <Field.Control {...input} type="text" inputMode="search" autoComplete="off" onValueChange={onChange} />
        {rest.value && !frame.disabled && (
          <button
            type="button"
            className={s.inside}
            aria-label="Clear the search"
            onClick={() => {
              onChange('');
              box.current?.querySelector('input')?.focus();
            }}
          >
            <X size={20} />
          </button>
        )}
      </div>
    </Frame>
  );
}
