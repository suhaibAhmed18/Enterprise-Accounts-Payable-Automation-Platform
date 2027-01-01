'use client';
import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { IconButton } from '@/ui';
import s from './copy-line.module.css';

/** A value that has to be typed in somewhere else, so it can be copied with one press. */
export function CopyLine({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className={s.line}>
      <div>
        <span>{label}</span>
        <code>{value}</code>
      </div>
      <IconButton
        look="quiet"
        label={copied ? 'Copied' : `Copy: ${label}`}
        icon={copied ? <Check size={20} /> : <Copy size={20} />}
        onClick={() =>
          void navigator.clipboard.writeText(value).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          })
        }
      />
    </div>
  );
}
