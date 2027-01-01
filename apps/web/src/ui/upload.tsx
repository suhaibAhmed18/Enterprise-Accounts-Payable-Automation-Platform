'use client';
import { Progress } from '@base-ui/react/progress';
import { Check, CircleAlert, FileText, Upload as UploadIcon, X } from 'lucide-react';
import { type PointerEvent, useId, useRef, useState } from 'react';
import { cx } from '@/lib/cx';
import { type FileRule, showSize } from '@/lib/files';
import { feel } from '@/lib/phone';
import { IconButton } from './button';
import { useGlide } from './glide';
import p from './panels.module.css';

interface DropProps extends FileRule {
  label: string;
  onFiles: (files: File[]) => void;
  disabled?: boolean;
}

/** Drop files on it, or press it to choose some. The window for choosing belongs to the computer and looks like the computer. */
export function DropArea({ label, endings, maxMB, onFiles, disabled }: DropProps) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const note = useId();
  return (
    <>
      <button
        type="button"
        className={cx(p.drop, over && p.over)}
        disabled={disabled}
        aria-describedby={note}
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          if (!disabled) onFiles([...e.dataTransfer.files]);
        }}
      >
        <UploadIcon size={30} aria-hidden="true" />
        <b>{over ? 'Let go to add the files' : label}</b>
        <span id={note}>
          {endings.map((e) => e.toUpperCase()).join(', ')}, up to {maxMB} MB each
        </span>
      </button>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        accept={endings.map((e) => `.${e}`).join(',')}
        onChange={(e) => {
          onFiles([...(e.target.files ?? [])]);
          // Choosing the same file again should work.
          e.target.value = '';
        }}
      />
    </>
  );
}

/** A finger pushes a row to the left. Past a third of its width it goes, before that it comes back. The cross beside it does the same. */
const pushAway = (gone: () => void) => {
  let from: { x: number; y: number; el: HTMLElement } | null = null;
  const back = () => { if (from) { from.el.style.transition = 'translate 0.22s cubic-bezier(0.2, 0.8, 0.2, 1)'; from.el.style.translate = ''; } from = null; };
  return {
    onPointerDown: (e: PointerEvent<HTMLElement>) => { if (e.pointerType === 'touch') { from = { x: e.clientX, y: e.clientY, el: e.currentTarget }; e.currentTarget.style.transition = 'none'; } },
    onPointerMove: (e: PointerEvent<HTMLElement>) => { if (!from) return; const way = e.clientX - from.x; if (Math.abs(e.clientY - from.y) > 24 && Math.abs(way) < 24) return back(); from.el.style.translate = `${Math.min(0, way)}px 0`; },
    onPointerUp: (e: PointerEvent<HTMLElement>) => { if (!from) return; const far = from.x - e.clientX > from.el.clientWidth / 3; if (far) { feel(12); from = null; gone(); } else back(); },
    onPointerCancel: back,
  };
};

export interface FileRow {
  id: string;
  name: string;
  size: number;
  /** 0 to 100. */
  progress: number;
  error?: string;
}

export function FileList({ files, onRemove }: { files: FileRow[]; onRemove: (id: string) => void }) {
  const list = useRef<HTMLUListElement>(null);
  useGlide(list);
  return (
    <ul ref={list} className={p.files}>
      {files.map((f) => (
        <li key={f.id} data-id={f.id} className={cx(p.file, f.error && p.refused)} {...pushAway(() => onRemove(f.id))}>
          <span className={p.fileMark} aria-hidden="true">
            {f.error ? <CircleAlert size={22} /> : f.progress === 100 ? <Check size={22} strokeWidth={3} /> : <FileText size={22} />}
          </span>
          <div className={p.fileText}>
            <b>{f.name}</b>
            {f.error ? (
              <span>{f.error}</span>
            ) : f.progress === 100 ? (
              <span>{showSize(f.size)}, uploaded</span>
            ) : (
              <Progress.Root value={f.progress} className={p.progress} aria-label={`Uploading ${f.name}`}>
                <Progress.Track className={p.progressTrack}>
                  <Progress.Indicator className={p.progressFill} />
                </Progress.Track>
                <Progress.Value />
              </Progress.Root>
            )}
          </div>
          <IconButton look="quiet" label={f.progress < 100 && !f.error ? `Stop ${f.name}` : `Remove ${f.name}`} icon={<X size={20} />} onClick={() => onRemove(f.id)} />
        </li>
      ))}
    </ul>
  );
}
