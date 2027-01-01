'use client';
import { Combobox } from '@base-ui/react/combobox';
import { Select as Base } from '@base-ui/react/select';
import { Check, ChevronDown, X } from 'lucide-react';
import { useState } from 'react';
import s from './controls.module.css';
import { type FieldProps, Frame } from './field';
import o from './overlays.module.css';

export interface Option {
  value: string;
  label: string;
  /** A second, quieter line. */
  note?: string;
  disabled?: boolean;
}
export interface OptionGroup {
  label: string;
  options: Option[];
}

const Arrow = () => <ChevronDown size={22} className={s.turns} aria-hidden="true" />;

const Line = ({ option }: { option: Option }) => (
  <Base.Item value={option.value} label={option.label} disabled={option.disabled} className={o.item}>
    <div>
      <Base.ItemText>{option.label}</Base.ItemText>
      {option.note && <small>{option.note}</small>}
    </div>
    <Base.ItemIndicator>
      <Check size={20} strokeWidth={3} aria-hidden="true" />
    </Base.ItemIndicator>
  </Base.Item>
);

interface SelectProps extends FieldProps {
  options: Option[] | OptionGroup[];
  value: string | null;
  onChange: (value: string) => void;
  placeholder?: string;
}

/** One of up to about ten known choices. For longer lists use `SearchSelect`. */
export function Select({ options, value, onChange, placeholder = 'Choose', ...frame }: SelectProps) {
  const groups = options.length && 'options' in options[0] ? (options as OptionGroup[]) : null;
  const all = groups ? groups.flatMap((g) => g.options) : (options as Option[]);
  return (
    <Frame {...frame} ownLabel>
      <Base.Root items={all} value={value} onValueChange={(v) => v !== null && onChange(v)}>
        <Base.Label className={s.label}>
          {frame.label}
          {frame.optional && <span> (optional)</span>}
        </Base.Label>
        <Base.Trigger className={s.box}>
          <Base.Value className={s.value} placeholder={placeholder} />
          <Base.Icon className={s.block}>
            <Arrow />
          </Base.Icon>
        </Base.Trigger>
        <Base.Portal>
          <Base.Positioner className={o.layer} sideOffset={-2} align="start" alignItemWithTrigger={false}>
            <Base.Popup className={o.sheet}>
              <Base.List className={o.list}>
                {groups
                  ? groups.map((g) => (
                      <Base.Group key={g.label} className={o.group}>
                        <Base.GroupLabel className={o.groupLabel}>{g.label}</Base.GroupLabel>
                        {g.options.map((x) => (
                          <Line key={x.value} option={x} />
                        ))}
                      </Base.Group>
                    ))
                  : all.map((x) => <Line key={x.value} option={x} />)}
              </Base.List>
            </Base.Popup>
          </Base.Positioner>
        </Base.Portal>
      </Base.Root>
    </Frame>
  );
}

const Matches = ({ nothing }: { nothing: string }) => (
  <Combobox.Portal>
    <Combobox.Positioner className={o.layer} sideOffset={-2} align="start">
      <Combobox.Popup className={o.sheet}>
        <Combobox.Empty className={o.nothing}>{nothing}</Combobox.Empty>
        <Combobox.List className={o.list}>
          {(option: Option) => (
            <Combobox.Item key={option.value} value={option} disabled={option.disabled} className={o.item}>
              <div>
                {option.label}
                {option.note && <small>{option.note}</small>}
              </div>
              <Combobox.ItemIndicator>
                <Check size={20} strokeWidth={3} aria-hidden="true" />
              </Combobox.ItemIndicator>
            </Combobox.Item>
          )}
        </Combobox.List>
      </Combobox.Popup>
    </Combobox.Positioner>
  </Combobox.Portal>
);

interface SearchProps extends FieldProps {
  options: Option[];
  placeholder?: string;
  /** What the open list says when nothing matches. */
  nothing?: string;
  /** For lists that are too long to send whole: the page looks them up while somebody types, and hands in what fits. */
  onSearch?: (text: string) => void;
  /** Names of chosen values that are not among the options right now. */
  known?: Option[];
}

const same = (a: Option, b: Option) => a.value === b.value;
// Base UI empties a closed field on Escape. People press Escape to get out of something, not to lose what they chose, so both
// fields below leave that change out.

/** Remembers the names of what was chosen, because a list that is looked up changes while somebody types. */
function useNames(options: Option[], known: Option[] | undefined) {
  const [chosen, setChosen] = useState<Option[]>([]);
  return { find: (value: string) => [...options, ...chosen, ...(known ?? [])].find((x) => x.value === value), keep: (list: Option[]) => setChosen((now) => [...now, ...list].filter((x, i, all) => all.findIndex((y) => y.value === x.value) === i)) };
}
const lookUp = (onSearch: ((text: string) => void) | undefined) =>
  onSearch ? { filter: null, onInputValueChange: (text: string, { reason }: { reason: string }) => { if (reason === 'input-change' || reason === 'input-clear') onSearch(text); else if (reason !== 'input-press') onSearch(''); } } : {};

/** One of many, found by typing. */
export function SearchSelect({
  options,
  value,
  onChange,
  placeholder = 'Type to search',
  nothing = 'Nothing matches. Check the spelling.',
  onSearch,
  known,
  ...frame
}: SearchProps & { value: string | null; onChange: (value: string | null) => void }) {
  const names = useNames(options, known);
  return (
    <Frame {...frame}>
      <Combobox.Root
        items={options}
        value={(value && names.find(value)) || null}
        onValueChange={(v: Option | null, { reason }) => {
          if (reason === 'escape-key') return;
          if (v) names.keep([v]);
          onChange(v?.value ?? null);
        }}
        {...lookUp(onSearch)}
        isItemEqualToValue={same}
        autoHighlight
      >
        <Combobox.InputGroup className={s.box}>
          <Combobox.Input placeholder={placeholder} />
          <Combobox.Clear className={s.inside} aria-label="Clear the choice">
            <X size={20} />
          </Combobox.Clear>
          <Combobox.Trigger className={s.block} aria-label="Open the list">
            <Arrow />
          </Combobox.Trigger>
        </Combobox.InputGroup>
        <Matches nothing={nothing} />
      </Combobox.Root>
    </Frame>
  );
}

/** Several of many. Every choice becomes a block that can be removed again. */
export function MultiSelect({
  options,
  value,
  onChange,
  placeholder = 'Type to search',
  nothing = 'Nothing matches. Check the spelling.',
  onSearch,
  known,
  ...frame
}: SearchProps & { value: string[]; onChange: (value: string[]) => void }) {
  const names = useNames(options, known);
  return (
    <Frame {...frame}>
      <Combobox.Root
        multiple
        items={options}
        value={value.flatMap((x) => names.find(x) ?? [])}
        onValueChange={(v: Option[], { reason }) => {
          if (reason === 'escape-key') return;
          names.keep(v);
          onChange(v.map((x) => x.value));
        }}
        {...lookUp(onSearch)}
        isItemEqualToValue={same}
        autoHighlight
      >
        <Combobox.InputGroup className={s.box}>
          <Combobox.Chips className={s.chips}>
            <Combobox.Value>
              {(chosen: Option[]) => (
                <>
                  {chosen.map((x) => (
                    <Combobox.Chip key={x.value} className={s.chip} aria-label={x.label}>
                      <span>{x.label}</span>
                      <Combobox.ChipRemove aria-label={`Remove ${x.label}`}>
                        <X size={16} strokeWidth={2.5} />
                      </Combobox.ChipRemove>
                    </Combobox.Chip>
                  ))}
                  <Combobox.Input placeholder={chosen.length ? '' : placeholder} />
                </>
              )}
            </Combobox.Value>
          </Combobox.Chips>
          <Combobox.Trigger className={s.block} aria-label="Open the list">
            <Arrow />
          </Combobox.Trigger>
        </Combobox.InputGroup>
        <Matches nothing={nothing} />
      </Combobox.Root>
    </Frame>
  );
}
