'use client';
import { Tabs as Base } from '@base-ui/react/tabs';
import type { ReactNode } from 'react';
import o from './overlays.module.css';

interface Tab {
  value: string;
  label: string;
  count?: number;
  disabled?: boolean;
  content: ReactNode;
}

export function Tabs({ label, tabs, value, onChange }: { label: string; tabs: Tab[]; value: string; onChange: (value: string) => void }) {
  return (
    <Base.Root value={value} onValueChange={(v) => onChange(String(v))}>
      <Base.List className={o.tabList} aria-label={label}>
        {tabs.map((t) => (
          <Base.Tab key={t.value} value={t.value} disabled={t.disabled} className={o.tab}>
            {t.label}
            {t.count !== undefined && ` ${t.count}`}
          </Base.Tab>
        ))}
        <Base.Indicator className={o.tabMark} />
      </Base.List>
      {tabs.map((t) => (
        <Base.Panel key={t.value} value={t.value} className={o.panel}>
          {t.content}
        </Base.Panel>
      ))}
    </Base.Root>
  );
}
