'use client';
import { Menu as Base } from '@base-ui/react/menu';
import type { ReactElement, ReactNode } from 'react';
import { cx } from '@/lib/cx';
import o from './overlays.module.css';

export interface MenuEntry {
  label: string;
  icon?: ReactNode;
  onSelect: () => void;
  disabled?: boolean;
  /** Deletes or refuses something. Shown in red, below a line. */
  grave?: boolean;
}

/** The actions that are used less often. */
export function Menu({ trigger, entries }: { trigger: ReactElement; entries: MenuEntry[] }) {
  return (
    <Base.Root>
      <Base.Trigger render={trigger} />
      <Base.Portal>
        <Base.Positioner className={o.layer} align="start" sideOffset={4}>
          <Base.Popup className={o.sheet}>
            {entries.map((x, i) => (
              <div key={x.label} role="presentation">
                {x.grave && !entries[i - 1]?.grave && i > 0 && <Base.Separator className={o.rule} />}
                <Base.Item className={cx(o.menuItem, x.grave && o.grave)} disabled={x.disabled} onClick={x.onSelect}>
                  {x.icon}
                  {x.label}
                </Base.Item>
              </div>
            ))}
          </Base.Popup>
        </Base.Positioner>
      </Base.Portal>
    </Base.Root>
  );
}
