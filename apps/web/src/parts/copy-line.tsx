'use client';
import { CopyButton } from '@/ui';
import s from './copy-line.module.css';

/** A value that has to be typed in somewhere else, so it can be copied with one press. */
export const CopyLine = ({ label, value }: { label: string; value: string }) => (
  <div className={s.line}>
    <div>
      <span>{label}</span>
      <code>{value}</code>
    </div>
    <CopyButton short label={`Copy: ${label}`} value={value} />
  </div>
);
