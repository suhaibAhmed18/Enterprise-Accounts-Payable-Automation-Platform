import type { Rule } from '@apex/shared';
import type { ReactNode } from 'react';
import s from './rules.module.css';
import { type Choices, sayStep, sayWhen, type Trouble } from './words';

/** Rules as sentences. They are numbered, because the first one that fits counts. */
export function RuleList({ rules, choices, trouble = [], actions, counts, top }: { rules: Rule[]; choices: Choices; trouble?: Trouble[]; actions?: (rule: Rule, index: number) => ReactNode; counts?: Map<string, number>; /** Directly below the title of the page. */ top?: boolean }) {
  const Name = top ? 'h2' : 'h3';
  return (
    <ol className={s.rules}>
      {rules.map((r, i) => (
        <li key={r.id}>
          <div className={s.number} aria-hidden="true">{i + 1}</div>
          <div className={s.rule}>
            <Name>{r.name}</Name>
            <p>{sayWhen(r, choices)}.</p>
            <ol className={s.steps}>
              {r.steps.map((x, n) => <li key={`${n} ${x.name}`}><b>{x.name}</b> {sayStep(x, choices)}</li>)}
              {!r.steps.length && <li>Nobody yet</li>}
            </ol>
            {counts && <p className={s.count}>{counts.get(r.id) ? `Fits ${counts.get(r.id)} of the last invoices` : 'Fits none of the last invoices'}</p>}
            {trouble.filter((t) => t.ruleId === r.id).map((t) => <p key={t.message} className={t.serious ? s.wrong : `${s.odd} lit`} role={t.serious ? 'alert' : undefined}>{t.message}</p>)}
          </div>
          {actions && <div className={s.actions}>{actions(r, i)}</div>}
        </li>
      ))}
    </ol>
  );
}
