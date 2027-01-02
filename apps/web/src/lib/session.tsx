'use client';
import { type Me, mayIn, type Permission } from '@apex/shared';
import { createContext, type ReactNode, useContext, useState } from 'react';
import { ownDrafts } from './draft';

const Session = createContext<Me | null>(null);
export function SessionProvider({ me, children }: { me: Me; children: ReactNode }) {
  // Before anything below reads them: a session can end without anybody pressing "Sign out".
  useState(() => ownDrafts(me.id));
  return <Session value={me}>{children}</Session>;
}

export function useSession() {
  const me = useContext(Session);
  if (!me) throw new Error('This part needs somebody who is signed in.');
  return {
    me,
    /** Hides what the server would refuse. Without a company: whether they may do it anywhere. */
    can: (permission: Permission, companyId?: string | null) => (companyId === undefined ? me.can.includes(permission) : mayIn(me.grants, permission, companyId)),
  };
}
