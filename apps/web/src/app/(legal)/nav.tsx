'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LEGAL } from '@/parts/legal-links';

export function Nav() {
  const path = usePathname();
  return (
    <nav aria-label="Privacy and terms">
      <ul>
        {LEGAL.map((l) => (
          <li key={l.href}>
            <Link href={l.href} aria-current={path === l.href ? 'page' : undefined}>
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
