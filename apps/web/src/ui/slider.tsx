'use client';
import { Slider as Base } from '@base-ui/react/slider';
import { feel } from '@/lib/phone';
import s from './controls.module.css';

interface Common {
  label: string;
  min: number;
  max: number;
  step?: number;
  format?: Intl.NumberFormatOptions;
  disabled?: boolean;
}

const say = (n: number, format?: Intl.NumberFormatOptions) => n.toLocaleString('en-US', format);

export function Slider({ label, min, max, step, format, disabled, value, onChange }: Common & { value: number; onChange: (value: number) => void }) {
  return (
    <Base.Root
      className={s.slider}
      value={value}
      onValueChange={(v) => { if (v !== value) feel(4); onChange(v as number); }}
      {...{ min, max, step, format, disabled }}
      locale="en-US"
    >
      <div className={s.sliderHead}>
        <Base.Label className={s.label}>{label}</Base.Label>
        <Base.Value className={s.sliderValue} />
      </div>
      <Base.Control className={s.sliderControl}>
        <Base.Track className={s.track}>
          <Base.Indicator className={s.fill} />
          <Base.Thumb className={s.thumb} />
        </Base.Track>
      </Base.Control>
      <p className={s.ends} aria-hidden="true">
        <span>{say(min, format)}</span>
        <span>{say(max, format)}</span>
      </p>
    </Base.Root>
  );
}

/** From and to on one line, with a handle for each. */
export function RangeSlider({
  label,
  min,
  max,
  step,
  format,
  disabled,
  value,
  onChange,
}: Common & { value: [number, number]; onChange: (value: [number, number]) => void }) {
  return (
    <Base.Root
      className={s.slider}
      value={value}
      onValueChange={(v) => onChange(v as [number, number])}
      {...{ min, max, step, format, disabled }}
      locale="en-US"
    >
      <div className={s.sliderHead}>
        <Base.Label className={s.label}>{label}</Base.Label>
        <Base.Value className={s.sliderValue}>{(shown) => shown.join(' to ')}</Base.Value>
      </div>
      <Base.Control className={s.sliderControl}>
        <Base.Track className={s.track}>
          <Base.Indicator className={s.fill} />
          <Base.Thumb index={0} className={s.thumb} getAriaLabel={() => `${label}, from`} />
          <Base.Thumb index={1} className={s.thumb} getAriaLabel={() => `${label}, to`} />
        </Base.Track>
      </Base.Control>
      <p className={s.ends} aria-hidden="true">
        <span>{say(min, format)}</span>
        <span>{say(max, format)}</span>
      </p>
    </Base.Root>
  );
}
