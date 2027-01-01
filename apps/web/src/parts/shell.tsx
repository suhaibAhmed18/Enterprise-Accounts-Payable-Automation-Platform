'use client';
import type { Permission } from '@apex/shared';
import { Menu as MenuIcon, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type ReactNode, useState } from 'react';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { Button, Press } from '@/ui';
import { Logo } from './logo';
import s from './shell.module.css';

const WORK: { href: string; label: string; need: Permission }[] = [
  { href: '/invoices', label: 'Invoices', need: 'invoices.view' },
  { href: '/exceptions', label: 'Exceptions', need: 'invoices.view' },
  { href: '/approvals', label: 'Approvals', need: 'invoices.view' },
  { href: '/suppliers', label: 'Suppliers', need: 'suppliers.view' },
  { href: '/orders', label: 'Orders', need: 'orders.view' },
  { href: '/reports', label: 'Reports', need: 'reports.view' },
];
const SETUP: typeof WORK = [
  { href: '/rules', label: 'Approval rules', need: 'rules.view' },
  { href: '/companies', label: 'Companies', need: 'org.edit' },
  { href: '/people', label: 'People', need: 'people.edit' },
  { href: '/connections', label: 'Connections', need: 'erp.view' },
  { href: '/audit', label: 'Audit trail', need: 'audit.view' },
  { href: '/settings', label: 'Settings', need: 'settings.edit' },
];

export function Shell({ children }: { children: ReactNode }) {
  const { me, can } = useSession();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const setup = SETUP.filter((l) => can(l.need));
  const links = (list: typeof WORK) =>
    list
      .filter((l) => can(l.need))
      .map((l) => (
        <li key={l.href}>
          <Link href={l.href} aria-current={path === l.href ? 'page' : path.startsWith(`${l.href}/`) ? 'true' : undefined} onClick={() => setOpen(false)}>
            {l.label}
          </Link>
        </li>
      ));
  return (
    <div className={s.app}>
      <a className={s.skip} href="#content">
        Skip to the content
      </a>
      <header className={s.rail}>
        <div className={s.bar}>
          <Link href="/" className={s.home} aria-label="Apex AP, start page">
            <Logo />
          </Link>
          <div className={s.toggle}>
            <Button look="quiet" icon={open ? <X size={20} /> : <MenuIcon size={20} />} aria-expanded={open} aria-controls="menu" onClick={() => setOpen(!open)}>
              Menu
            </Button>
          </div>
        </div>
        <div className={open ? `${s.menu} ${s.open}` : s.menu} id="menu">
          <nav aria-label="Main">
            <ul>{links(WORK)}</ul>
            {setup.length > 0 && (
              <>
                <h2 id="setup">Setup</h2>
                <ul aria-labelledby="setup">{links(SETUP)}</ul>
              </>
            )}
          </nav>
          <div className={s.me}>
            <Link href="/account" aria-current={path === '/account' ? 'page' : undefined} onClick={() => setOpen(false)}>
              {me.name}
            </Link>
            <Press onClick={() => void api.post('auth/sign-out').finally(() => location.assign('/sign-in'))}>
              Sign out
            </Press>
          </div>
        </div>
      </header>
      <main className={s.main} id="content" tabIndex={-1}>
        {children}
      </main>
    </div>
  );
}
