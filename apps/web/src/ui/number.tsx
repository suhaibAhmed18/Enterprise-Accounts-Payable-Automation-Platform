'use client';
import { NumberField as Base } from '@base-ui/react/number-field';
import { Minus, Plus } from 'lucide-react';
import s from './controls.module.css';
import { type FieldProps, Frame } from './field';

interface NumberProps extends FieldProps {
  value: number | null;
  onChange: (value: number | null) => void;
  min?: number;
  max?: number;
  step?: number;
}

/** A count, with a block for one less and one more. The arrow keys do the same. */
export function NumberField({ value, onChange, min, max, step = 1, ...frame }: NumberProps) {
  return (
    <Frame {...frame}>
      <Base.Root value={value} onValueChange={onChange} min={min} max={max} step={step} locale="en-US">
        <Base.Group className={s.box}>
          <Base.Input />
          <div className={s.steppers}>
            <Base.Decrement className={s.inside} aria-label="One less">
              <Minus size={18} />
            </Base.Decrement>
            <Base.Increment className={s.inside} aria-label="One more">
              <Plus size={18} />
            </Base.Increment>
          </div>
        </Base.Group>
      </Base.Root>
    </Frame>
  );
}

const CENTS = { minimumFractionDigits: 2, maximumFractionDigits: 2 };

/** An amount in US dollars. Shows the thousands and both cents as soon as you leave the field. */
export function MoneyField({ value, onChange, min = 0, max, ...frame }: NumberProps) {
  return (
    <Frame {...frame}>
      <Base.Root value={value} onValueChange={onChange} min={min} max={max} format={CENTS} locale="en-US">
        <Base.Group className={s.box}>
          <span className={s.lead} aria-hidden="true">
            $
          </span>
          <Base.Input aria-roledescription="Amount in US dollars" />
        </Base.Group>
      </Base.Root>
    </Frame>
  );
}
