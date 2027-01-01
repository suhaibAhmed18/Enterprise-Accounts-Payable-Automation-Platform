'use client';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useMessages } from '@/ui';
import { ApiError } from './api';

interface Options<T> {
  /** What happened, for the message in the corner. Leave it out when the page itself shows it. */
  done?: string | ((result: T) => string);
  then?: (result: T) => void;
  /** Lists that have to be loaded again, by the start of their key. Everything when left out. */
  refresh?: string[];
}

/** Sends something, keeps the button busy, and puts what is wrong below the right field. */
export function useSave<A extends unknown[], T>(send: (...args: A) => Promise<T>, { done, then, refresh }: Options<T> = {}) {
  const [busy, setBusy] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
  const messages = useMessages();
  const client = useQueryClient();
  return {
    busy,
    fields,
    clear: () => setFields({}),
    save: async (...args: A): Promise<T | undefined> => {
      if (busy) return undefined;
      setBusy(true);
      setFields({});
      try {
        const result = await send(...args);
        await (refresh ? Promise.all(refresh.map((key) => client.invalidateQueries({ queryKey: [key] }))) : client.invalidateQueries());
        if (done) messages.done(typeof done === 'function' ? done(result) : done);
        then?.(result);
        return result;
      } catch (err) {
        const problem = err instanceof ApiError ? err : new ApiError(0, 'fault', 'Something went wrong. Try again in a moment.');
        setFields(problem.fields);
        // Somebody else was faster. Show how it is now, behind the message that says so.
        if (problem.status === 409) void client.invalidateQueries();
        // The person closed "Confirm it is you" themselves, so nothing needs explaining.
        if (!Object.keys(problem.fields).length && problem.code !== 'confirm') messages.failed(problem.message);
        return undefined;
      } finally {
        setBusy(false);
      }
    },
  };
}
