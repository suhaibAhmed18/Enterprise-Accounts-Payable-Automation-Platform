'use client';
import type { Page } from '@apex/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { api, query } from '@/lib/api';

/** Suppliers for a field where one is found by typing. There can be thousands, so the server looks for them. */
export function useSuppliers() {
  const [search, setSearch] = useState('');
  const [asked, setAsked] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setAsked(search.trim()), 200);
    return () => clearTimeout(t);
  }, [search]);
  const list = useQuery({ queryKey: ['suppliers', 'choices', asked], queryFn: () => api.get<Page<{ id: string; name: string; city: string | null; state: string | null }>>(`suppliers${query({ search: asked, size: 50 })}`), placeholderData: keepPreviousData });
  const options = (list.data?.rows ?? []).map((s) => ({ value: s.id, label: s.name, note: [s.city, s.state].filter(Boolean).join(', ') || undefined }));
  const seen = useRef(new Map<string, string>());
  useEffect(() => { for (const o of options) seen.current.set(o.value, o.label); });
  return {
    /** The name of a supplier that was in the list at some point. */
    nameOf: (id: string) => seen.current.get(id),
    search: asked,
    onSearch: setSearch,
    options,
    nothing: list.isPending || asked !== search.trim() ? 'Looking for it' : 'No supplier with this name.',
  };
}
