'use client';
import { Tooltip } from '@base-ui/react/tooltip';
import type { ReactElement } from 'react';
import o from './overlays.module.css';

/** A short explanation on hover and on keyboard focus. Never the only place where something important is said. */
export function Tip({ text, children }: { text: string; children: ReactElement }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger delay={350} render={children} />
      <Tooltip.Portal>
        <Tooltip.Positioner className={o.layer} sideOffset={10}>
          <Tooltip.Popup className={o.tip}>
            <Tooltip.Arrow className={o.tipArrow} />
            {text}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
