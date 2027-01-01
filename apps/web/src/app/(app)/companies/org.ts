import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

export interface Company {
  id: string;
  name: string;
  code: string;
  legalName: string | null;
  street: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  currency: string;
  taxRate: string | null;
  priceTolerance: string;
  orderNeededAbove: string | null;
  active: boolean;
  version: number;
}
export interface Branch {
  id: string;
  companyId: string;
  name: string;
  city: string | null;
  state: string | null;
  taxRate: string | null;
  active: boolean;
  version: number;
}
export interface Department {
  id: string;
  companyId: string;
  branchId: string | null;
  name: string;
  code: string | null;
  managerId: string | null;
  managerName: string | null;
  active: boolean;
  version: number;
}
export interface Org {
  companies: Company[];
  branches: Branch[];
  departments: Department[];
}

export const useOrg = (enabled = true) => useQuery({ queryKey: ['org'], queryFn: () => api.get<Org>('org'), enabled });

/** "Grand Rapids, MI", or whichever of the two is known. */
export const place = (at: { city: string | null; state: string | null }) => [at.city, at.state].filter(Boolean).join(', ');
/** The database answers 8.2500 for 8.25. Tax rates need all their digits, so nothing is rounded. */
export const showRate = (rate: string) => `${Number(rate)}%`;
/** What people type into a rate: "6", "6%" or nothing. */
export const readRate = (typed: string) => typed.replace('%', '').trim() || null;
