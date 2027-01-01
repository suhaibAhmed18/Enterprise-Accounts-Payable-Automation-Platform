'use client';
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { ApiError, api } from '@/lib/api';
import { refuseFile } from '@/lib/files';
import { useSession } from '@/lib/session';
import { Button, Dialog, DropArea, FileList, type FileRow, Select } from '@/ui';

const RULE = { endings: ['pdf', 'png', 'jpg', 'jpeg', 'tif', 'tiff'], maxMB: 25 };

/** Every file is sent on its own, so that a bad one does not hold up the others. */
export function Upload({ onClose }: { onClose: () => void }) {
  const { me, can } = useSession();
  const client = useQueryClient();
  const companies = me.companies.filter((c) => can('invoices.edit', c.id));
  // Somebody who works for all companies can leave it to the page.
  const PAGE = 'page';
  const mayLeave = companies.length > 1 && can('invoices.edit', null);
  const [companyId, setCompanyId] = useState(mayLeave ? PAGE : companies.length === 1 ? companies[0]!.id : '');
  const [files, setFiles] = useState<FileRow[]>([]);
  const count = useRef(0);
  const change = (id: string, to: Partial<FileRow>) => setFiles((now) => now.map((f) => (f.id === id ? { ...f, ...to } : f)));
  const send = async (added: File[]) => {
    const rows = added.map((file) => { count.current += 1; return { file, id: String(count.current), error: refuseFile(file, RULE) ?? undefined }; });
    setFiles((now) => [...now, ...rows.map(({ file, id, error }) => ({ id, name: file.name, size: file.size, progress: error ? 0 : 10, error }))]);
    for (const { file, id, error } of rows) {
      if (error) continue;
      const form = new FormData();
      form.set('companyId', companyId === PAGE ? companies[0]!.id : companyId);
      if (companyId === PAGE) form.set('byPage', 'true');
      form.append('file', file, file.name);
      change(id, { progress: 50 });
      try {
        const { files: [done] } = await api.post<{ files: { error?: string }[] }>('invoices/upload', form);
        change(id, done?.error ? { error: done.error } : { progress: 100 });
      } catch (err) {
        change(id, { error: err instanceof ApiError ? err.message : 'This file could not be sent. Try again.' });
      }
    }
    await client.invalidateQueries({ queryKey: ['invoices'] });
  };
  const done = files.filter((f) => f.progress === 100).length;
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()} title="Add invoices" actions={<Button look="main" onClick={onClose}>{done ? `Done, ${done} added` : 'Close'}</Button>}>
      <Select label="For which company" value={companyId || null} onChange={setCompanyId} options={[...(mayLeave ? [{ value: PAGE, label: 'The one that stands on the invoice' }] : []), ...companies.map((c) => ({ value: c.id, label: c.name }))]} />
      <DropArea label="Drop invoices here, or press to choose" {...RULE} endings={['pdf', 'png', 'jpg', 'tiff']} onFiles={(f) => void send(f)} disabled={!companyId} />
      <FileList files={files} onRemove={(id) => setFiles(files.filter((f) => f.id !== id))} />
    </Dialog>
  );
}
