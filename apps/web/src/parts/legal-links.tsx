import Link from 'next/link';
import s from './legal-links.module.css';

export const LEGAL = [
  { href: '/privacy', label: 'Privacy' },
  { href: '/terms', label: 'Terms of use' },
  { href: '/cookies', label: 'Cookies' },
] as const;

/** The three pages that open without signing in. */
export const LegalLinks = () => (
  <nav className={s.links} aria-label="Privacy and terms">
    <ul>
      {LEGAL.map((l) => (
        <li key={l.href}>
          <Link href={l.href}>{l.label}</Link>
        </li>
      ))}
    </ul>
  </nav>
);
