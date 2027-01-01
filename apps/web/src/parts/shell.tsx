'use client';
import type { Permission } from '@apex/shared';
import { useQuery } from '@tanstack/react-query';
import { Building2, ChartColumn, ClipboardList, Ellipsis, FileText, Link2, Moon, ScrollText, Search, Stamp, Sun, TriangleAlert, Truck, Users, WifiOff } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type ComponentType, type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { dropDrafts } from '@/lib/draft';
import { isDark, setLook, useLook } from '@/lib/look';
import { useKeyboardSpace, useOnline } from '@/lib/phone';
import { useSession } from '@/lib/session';
import { tabsFor } from '@/lib/start';
import { Press, Sheet } from '@/ui';
import { Logo } from './logo';
import { Palette } from './palette';
import { Pull } from './pull';
import s from './shell.module.css';

interface Place { href: string; label: string; need: Permission; icon?: ComponentType<{ size?: number; 'aria-hidden'?: 'true' }> }
const WORK: Place[] = [
  { href: '/invoices', label: 'Invoices', need: 'invoices.view', icon: FileText },
  { href: '/exceptions', label: 'Exceptions', need: 'invoices.view', icon: TriangleAlert },
  { href: '/approvals', label: 'Approvals', need: 'invoices.view', icon: Stamp },
  { href: '/suppliers', label: 'Suppliers', need: 'suppliers.view', icon: Truck },
  { href: '/orders', label: 'Orders', need: 'orders.view', icon: ClipboardList },
  { href: '/reports', label: 'Reports', need: 'reports.view', icon: ChartColumn },
];
const SETUP: Place[] = [
  { href: '/rules', label: 'Approval rules', need: 'rules.view' },
  { href: '/companies', label: 'Companies', need: 'org.edit', icon: Building2 },
  { href: '/people', label: 'People', need: 'people.edit', icon: Users },
  { href: '/connections', label: 'Connections', need: 'erp.view', icon: Link2 },
  { href: '/audit', label: 'Audit trail', need: 'audit.view', icon: ScrollText },
  { href: '/settings', label: 'Settings', need: 'settings.edit' },
];

/** How much waits for this person. The pages behind the numbers keep them fresh. */
function useWaiting(): Record<string, number> {
  const { can } = useSession();
  const on = can('invoices.view');
  const approvals = useQuery({ queryKey: ['approvals'], queryFn: () => api.get<{ waiting: unknown[] }>('approvals'), enabled: on, refetchInterval: 60_000 });
  const stuck = useQuery({ queryKey: ['stuck', 'mine'], queryFn: () => api.get<{ total: number }>('invoices/stuck?mine=true&size=1'), enabled: on, refetchInterval: 60_000 });
  return { '/approvals': approvals.data?.waiting.length ?? 0, '/exceptions': stuck.data?.total ?? 0 };
}

export function Shell({ children }: { children: ReactNode }) {
  const { me, can } = useSession();
  const path = usePathname();
  const online = useOnline();
  const waiting = useWaiting();
  const [more, setMore] = useState(false);
  const [finding, setFinding] = useState(false);
  const main = useRef<HTMLElement>(null);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); setFinding((on) => !on); } };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  const look = useLook();
  useKeyboardSpace();
  const close = () => setMore(false);
  const here = (href: string) => (path === href ? ('page' as const) : path.startsWith(`${href}/`) ? ('true' as const) : undefined);
  const count = (href: string) => (waiting[href] ? <span className={s.count}>{waiting[href]}<span className="hidden-text"> waiting for you</span></span> : null);
  const links = (list: Place[]) =>
    list
      .filter((l) => can(l.need))
      .map((l) => (
        <li key={l.href}>
          <Link href={l.href} aria-current={here(l.href)} onClick={close}>
            {l.label} {count(l.href)}
          </Link>
        </li>
      ));
  const everything = (id: string) => (
    <>
      <nav aria-label="Main">
        <ul>{links(WORK)}</ul>
        {SETUP.some((l) => can(l.need)) && (
          <>
            <h2 id={id}>Setup</h2>
            <ul aria-labelledby={id}>{links(SETUP)}</ul>
          </>
        )}
      </nav>
      <div className={s.me}>
        <Link href="/account" aria-current={here('/account')} onClick={close}>
          {me.name}
        </Link>
        <Press onClick={() => setLook(isDark(look) ? 'light' : 'dark')}>
          {look === 'dark' ? 'Light colors' : 'Dark colors'} {look === 'dark' ? <Sun size={19} aria-hidden="true" /> : <Moon size={19} aria-hidden="true" />}
        </Press>
        <Press onClick={() => { dropDrafts(); void api.post('auth/sign-out').finally(() => location.assign('/sign-in')); }}>Sign out</Press>
      </div>
    </>
  );
  const tabs = tabsFor(me.grants.map((g) => g.role)).flatMap((href) => [...WORK, ...SETUP].find((l) => l.href === href && can(l.need)) ?? []);
  return (
    <div className={s.app}>
      <a className={s.skip} href="#content">
        Skip to the content
      </a>
      <header className={`${s.rail} lit`}>
        <Link href="/" className={s.home} aria-label="Apex AP, start page">
          <Logo />
        </Link>
        <Press className={s.find} aria-keyshortcuts="Control+K Meta+K" onClick={() => setFinding(true)}>
          <Search size={19} aria-hidden="true" /> <span>Find</span> <kbd>Ctrl K</kbd>
        </Press>
        <div className={s.menu}>{everything('setup')}</div>
      </header>
      <main ref={main} className={s.main} id="content" tabIndex={-1}>
        <Pull area={main} />
        {!online && (
          <p className={`${s.offline} lit`} role="status">
            <WifiOff size={20} aria-hidden="true" /> You are offline. What you see may be old, and nothing can be saved.
          </p>
        )}
        {children}
      </main>
      <nav className={`${s.tabs} lit`} aria-label="Most used">
        <i className={s.here} style={{ '--at': tabs.findIndex((t) => here(t.href)) < 0 ? tabs.length : tabs.findIndex((t) => here(t.href)), '--of': tabs.length + 1 } as CSSProperties} />
        {tabs.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} aria-current={here(href)}>
            <span>{Icon && <Icon size={23} aria-hidden="true" />}{count(href)}</span>
            {label}
          </Link>
        ))}
        <Press aria-haspopup="dialog" aria-current={tabs.some((t) => here(t.href)) ? undefined : 'true'} onClick={() => setMore(true)}>
          <span><Ellipsis size={23} aria-hidden="true" /></span>
          More
        </Press>
      </nav>
      <Palette open={finding} onOpenChange={setFinding} places={[...WORK, ...SETUP].filter((l) => can(l.need)).concat({ href: '/account', label: 'My account', need: 'org.view' })} />
      <Sheet title="Apex AP" open={more} onOpenChange={setMore}>
        <div className={s.menu}>{everything('setup-more')}</div>
      </Sheet>
    </div>
  );
}
