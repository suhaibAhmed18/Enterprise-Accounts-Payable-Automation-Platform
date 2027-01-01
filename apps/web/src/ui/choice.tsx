'use client';
import { Checkbox as BaseCheckbox } from '@base-ui/react/checkbox';
import { Field } from '@base-ui/react/field';
import { Fieldset } from '@base-ui/react/fieldset';
import { Radio } from '@base-ui/react/radio';
import { RadioGroup } from '@base-ui/react/radio-group';
import { Switch as BaseSwitch } from '@base-ui/react/switch';
import { Toggle } from '@base-ui/react/toggle';
import { ToggleGroup } from '@base-ui/react/toggle-group';
import { Check, CircleAlert, Minus } from 'lucide-react';
import { useRef } from 'react';
import { feel } from '@/lib/phone';
import s from './controls.module.css';
import type { FieldProps } from './field';
import { useMark } from './glide';

interface OnOff {
  label: string;
  note?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}

const Words = ({ label, note }: { label: string; note?: string }) => (
  <span className={s.words}>
    {label}
    {note && <small>{note}</small>}
  </span>
);

/** `some` is for a box that stands for several rows, of which only a part is chosen. */
export function Checkbox({ label, note, checked, some, onChange, disabled, invalid }: OnOff & { some?: boolean; invalid?: boolean }) {
  return (
    <Field.Root invalid={invalid} disabled={disabled}>
      <label className={s.choice}>
        <BaseCheckbox.Root checked={checked} indeterminate={some} onCheckedChange={onChange} className={s.check}>
          <BaseCheckbox.Indicator className={s.mark}>
            {some ? <Minus size={18} strokeWidth={4} /> : <Check size={18} strokeWidth={4} />}
          </BaseCheckbox.Indicator>
        </BaseCheckbox.Root>
        <Words label={label} note={note} />
      </label>
    </Field.Root>
  );
}

/** Takes effect at once. When a save button follows, use a checkbox. */
export function Switch({ label, note, checked, onChange, disabled }: OnOff) {
  return (
    <label className={s.choice}>
      <BaseSwitch.Root checked={checked} onCheckedChange={(on) => { feel(8); onChange(on); }} disabled={disabled} className={s.switch}>
        <BaseSwitch.Thumb className={s.knob} />
      </BaseSwitch.Root>
      <Words label={label} note={note} />
    </label>
  );
}

interface OneOf {
  options: { value: string; label: string; note?: string; disabled?: boolean }[];
  value: string | null;
  onChange: (value: string) => void;
}

export function Radios({ label, hint, error, disabled, options, value, onChange }: Omit<FieldProps, 'optional'> & OneOf) {
  return (
    <Field.Root invalid={Boolean(error)} disabled={disabled} className={s.field}>
      <Fieldset.Root
        className={s.choices}
        render={<RadioGroup value={value ?? ''} onValueChange={(v) => onChange(String(v))} />}
      >
        <Fieldset.Legend className={s.label}>{label}</Fieldset.Legend>
        {options.map((x) => (
          // Each choice is an item of its own. Without that, a screen reader says the name of the first one for all of them.
          <Field.Item key={x.value} disabled={disabled || x.disabled} render={<label className={s.choice} />}>
            <Radio.Root value={x.value} disabled={disabled || x.disabled} className={s.radio}>
              <Radio.Indicator className={s.dot} />
            </Radio.Root>
            <Words label={x.label} note={x.note} />
          </Field.Item>
        ))}
      </Fieldset.Root>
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

/** One of two to four short choices, side by side. One is always on. */
export function Segments({ label, options, value, onChange }: { label: string } & OneOf) {
  const box = useRef<HTMLDivElement>(null);
  useMark(box, '[data-pressed]');
  return (
    <ToggleGroup
      ref={box}
      aria-label={label}
      value={value === null ? [] : [value]}
      onValueChange={(v) => { if (v[0]) { feel(6); onChange(v[0]); } }}
      className={s.segments}
    >
      {options.map((x) => (
        <Toggle key={x.value} value={x.value} disabled={x.disabled} className={s.segment}>
          {x.label}
        </Toggle>
      ))}
    </ToggleGroup>
  );
}
