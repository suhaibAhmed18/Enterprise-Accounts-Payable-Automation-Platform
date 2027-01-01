'use client';
import { Field } from '@base-ui/react/field';
import { Popover } from '@base-ui/react/popover';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { useId, useState } from 'react';
import { type DateRange, DayPicker, type PropsBase } from 'react-day-picker';
import { cx } from '@/lib/cx';
import { type Day, readDay, sayDay, showDay, toDate, toDay } from '@/lib/dates';
import s from './controls.module.css';
import { type FieldProps, Frame } from './field';
import o from './overlays.module.css';

const look: PropsBase = {
  className: o.calendar,
  showOutsideDays: true,
  labels: {
    labelDayButton: (date, { today, selected }) =>
      `${date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}${today ? ', today' : ''}${selected ? ', chosen' : ''}`,
    labelPrevious: () => 'Month before',
    labelNext: () => 'Next month',
  },
  classNames: {
    months: o.months,
    month: o.month,
    month_caption: o.caption,
    nav: o.calendarNav,
    month_grid: o.days,
    weekday: o.weekday,
    day: o.day,
    today: o.today,
    outside: o.outside,
    disabled: o.blocked,
    selected: o.chosen,
    range_middle: o.between,
  },
  components: {
    Chevron: ({ orientation }) =>
      orientation === 'left' ? <ChevronLeft size={22} aria-hidden="true" /> : <ChevronRight size={22} aria-hidden="true" />,
  },
};

interface Limits {
  earliest?: Day;
  latest?: Day;
}

const blocked = ({ earliest, latest }: Limits) => [
  ...(earliest ? [{ before: toDate(earliest) }] : []),
  ...(latest ? [{ after: toDate(latest) }] : []),
];

export function Calendar({ value, onChange, focus, ...limits }: Limits & { value: Day | null; onChange: (day: Day) => void; focus?: boolean }) {
  const date = value ? toDate(value) : undefined;
  return (
    <DayPicker
      {...look}
      mode="single"
      required
      selected={date}
      onSelect={(d) => onChange(toDay(d))}
      defaultMonth={date}
      disabled={blocked(limits)}
      autoFocus={focus}
    />
  );
}

/** A day, typed or picked. Accepts 2/1/2027, 2-1-27 and the like. */
export function DateField({ value, onChange, earliest, latest, error, ...frame }: FieldProps & Limits & { value: Day | null; onChange: (day: Day | null) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [problem, setProblem] = useState<string>();
  const [open, setOpen] = useState(false);

  const settle = (text: string) => {
    setDraft(null);
    if (!text.trim()) {
      setProblem(undefined);
      onChange(null);
      return;
    }
    const day = readDay(text);
    if (!day) {
      setDraft(text);
      setProblem('Type a date like 02/01/2027.');
    } else if (earliest && day < earliest) {
      setDraft(text);
      setProblem(`Choose ${sayDay(earliest)} or later.`);
    } else if (latest && day > latest) {
      setDraft(text);
      setProblem(`Choose ${sayDay(latest)} or earlier.`);
    } else {
      setProblem(undefined);
      onChange(day);
    }
  };

  return (
    <Frame {...frame} error={problem ?? error}>
      <Popover.Root open={open} onOpenChange={setOpen}>
        <div className={s.box} data-popup-open={open ? '' : undefined}>
          <Field.Control
            type="text"
            inputMode="numeric"
            autoComplete="off"
            placeholder="mm/dd/yyyy"
            value={draft ?? (value ? showDay(value) : '')}
            onValueChange={setDraft}
            onBlur={() => draft !== null && settle(draft)}
            onKeyDown={(e) => e.key === 'Enter' && draft !== null && settle(draft)}
          />
          <Popover.Trigger className={s.block} disabled={frame.disabled} aria-label={`Open the calendar for ${frame.label}`}>
            <CalendarDays size={20} />
          </Popover.Trigger>
        </div>
        <Popover.Portal>
          <Popover.Positioner className={o.layer} align="end" sideOffset={-2}>
            <Popover.Popup className={cx(o.sheet, o.calendarSheet)} aria-label={frame.label}>
              <Calendar
                focus
                value={value}
                earliest={earliest}
                latest={latest}
                onChange={(day) => {
                  setDraft(null);
                  setProblem(undefined);
                  onChange(day);
                  setOpen(false);
                }}
              />
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    </Frame>
  );
}

export interface Days {
  from: Day;
  to: Day;
}

/** From one day to another, for filters and reports. */
export function DateRangeField({ value, onChange, ...frame }: FieldProps & { value: Days | null; onChange: (days: Days) => void }) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<DateRange>();
  const ids = useId();
  return (
    <Frame {...frame} ownLabel>
      <Popover.Root
        open={open}
        onOpenChange={(next) => {
          setPicked(next && value ? { from: toDate(value.from), to: toDate(value.to) } : undefined);
          setOpen(next);
        }}
      >
        <span className={s.label} id={`${ids}-label`}>
          {frame.label}
        </span>
        <Popover.Trigger className={s.box} disabled={frame.disabled} aria-labelledby={`${ids}-label ${ids}-value`}>
          <span className={s.value} id={`${ids}-value`} data-placeholder={value ? undefined : ''}>
            {value ? `${sayDay(value.from)} to ${sayDay(value.to)}` : 'Choose the first and last day'}
          </span>
          <span className={s.block}>
            <CalendarDays size={20} aria-hidden="true" />
          </span>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Positioner className={o.layer} align="start" sideOffset={-2}>
            <Popover.Popup className={cx(o.sheet, o.calendarSheet)} aria-label={frame.label}>
              <DayPicker
                {...look}
                mode="range"
                autoFocus
                min={0}
                resetOnSelect
                selected={picked}
                defaultMonth={picked?.from}
                onSelect={(range, _day, _marks, event) => {
                  setPicked(range);
                  if (range?.from && range.to) {
                    onChange({ from: toDay(range.from), to: toDay(range.to) });
                    setOpen(false);
                  }
                  event.stopPropagation();
                }}
              />
              <p className={o.calendarNote} role="status">
                {picked?.from && !picked.to ? 'Now choose the last day.' : 'Choose the first day.'}
              </p>
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    </Frame>
  );
}
