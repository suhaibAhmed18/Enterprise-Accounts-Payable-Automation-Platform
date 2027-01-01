import type { ReactNode } from 'react';
import s from './trouble.module.css';

/** A whole page for the moments when there is nothing else to show. */
export const Trouble = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className={`${s.trouble} lit`}>
    <h1>{title}</h1>
    {children}
  </div>
);
