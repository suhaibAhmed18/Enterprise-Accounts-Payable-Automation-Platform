import type { InvoiceState } from '@apex/shared';
import s from './journey.module.css';

const STEPS = ['Read', 'Checked', 'Approved', 'Posted'] as const;
const AT: Record<InvoiceState, number> = { reading: 0, checks: 1, approval: 2, posting: 3, posted: 4, rejected: -1 };

/** Four steps from the page to the books, and where this invoice is. */
export function Journey({ state }: { state: InvoiceState }) {
  const at = AT[state];
  if (at < 0) return null;
  return (
    <ol className={s.journey} aria-label="How far this invoice has come">
      {STEPS.map((name, i) => (
        <li key={name} data-is={i < at ? 'done' : i === at ? 'now' : 'next'} aria-current={i === at ? 'step' : undefined}>
          {name}
          <span className="hidden-text">{i < at ? ', done' : i === at ? ', happening now' : ', still to come'}</span>
        </li>
      ))}
    </ol>
  );
}
