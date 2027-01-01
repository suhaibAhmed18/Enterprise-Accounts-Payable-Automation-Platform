'use client';
import { type Me, mayIn, type Permission } from '@apex/shared';
import { createContext, type ReactNode, useContext } from 'react';

const Session = createContext<Me | null>(null);
export const SessionProvider = ({ me, children }: { me: Me; children: ReactNode }) => <Session value={me}>{children}</Session>;

export function useSession() {
  const me = useContext(Session);
  if (!me) throw new Error('This part needs somebody who is signed in.');
  return {
    me,
    /** Hides what the server would refuse. Without a company: whether they may do it anywhere. */
    can: (permission: Permission, companyId?: string | null) => (companyId === undefined ? me.can.includes(permission) : mayIn(me.grants, permission, companyId)),
  };
}
