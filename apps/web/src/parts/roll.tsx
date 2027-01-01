'use client';
import s from './roll.module.css';

/** A number whose changed digits roll to the new ones. Screen readers hear it as one number. */
export function Roll({ children }: { children: string }) {
  return (
    <span className={s.roll}>
      <span className="hidden-text">{children}</span>
      <span aria-hidden="true">
        {[...children].map((c, i) => (
          // Counted from the end, so that the cents stay the cents when a digit is added in front.
          <span key={children.length - i} className={s.place}><span key={c} className={/\d/.test(c) ? s.digit : undefined}>{c}</span></span>
        ))}
      </span>
    </span>
  );
}
