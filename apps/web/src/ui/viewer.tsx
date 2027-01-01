'use client';
import { ChevronLeft, ChevronRight, Download, MoveHorizontal, RotateCw, ZoomIn, ZoomOut } from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { useEffect, useRef, useState } from 'react';
import { Button } from './button';
import p from './panels.module.css';
import { Scroll } from './scroll';
import { Tip } from './tip';

// Parts of the full width, where 1 fills the panel.
const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];

const load = async () => {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
  return pdfjs;
};

interface ViewerProps {
  src: string;
  /** What the document is, for the download and for screen readers. */
  name: string;
  /** Pixels, or '100%' to fill the panel around it. */
  height?: number | string;
  /** The place that matters, as parts of the page. It is marked, and its page opens first. */
  mark?: { page: number; x: number; y: number; w: number; h: number } | null;
}

/** Shows a PDF with our own buttons instead of the viewer of the browser. */
export function Viewer({ src, name, height = 620, mark }: ViewerProps) {
  const [doc, setDoc] = useState<PDFDocumentProxy>();
  const [failed, setFailed] = useState<string>();
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [turn, setTurn] = useState(0);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let gone = false;
    let close: (() => void) | undefined;
    load()
      .then((pdfjs) => {
        const task = pdfjs.getDocument({ url: src });
        close = () => void task.destroy();
        if (gone) close();
        return task.promise;
      })
      .then((loaded) => {
        if (gone) return;
        setFailed(undefined);
        setDoc(loaded);
        setPage(Math.min(mark?.page ?? 1, loaded.numPages));
      })
      .catch(() => !gone && setFailed(src));
    return () => {
      gone = true;
      close?.();
    };
    // Another place on the same document must not load it again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, attempt]);
  const [marked, setMarked] = useState(mark);
  if (mark !== marked) {
    setMarked(mark);
    if (mark && doc) setPage(Math.min(mark.page, doc.numPages));
  }

  const at = ZOOMS.indexOf(zoom);
  const pages = doc?.numPages ?? 0;
  return (
    <section className={height === '100%' ? `${p.viewer} ${p.full}` : p.viewer} aria-label={name}>
      <div className={`${p.tools} lit`} role="toolbar" aria-label="Document">
        <Tool label="Page before" icon={<ChevronLeft size={22} />} disabled={page <= 1} onClick={() => setPage(page - 1)} />
        <span className={p.count} role="status">
          {pages ? `Page ${page} of ${pages}` : 'Page'}
        </span>
        <Tool label="Next page" icon={<ChevronRight size={22} />} disabled={page >= pages} onClick={() => setPage(page + 1)} />
        <i className={p.gap} />
        <Tool label="Smaller" icon={<ZoomOut size={20} />} disabled={!doc || at === 0} onClick={() => setZoom(ZOOMS[at - 1])} />
        <span className={`${p.count} ${p.spare}`}>{Math.round(zoom * 100)}%</span>
        <Tool label="Larger" icon={<ZoomIn size={20} />} disabled={!doc || at === ZOOMS.length - 1} onClick={() => setZoom(ZOOMS[at + 1])} />
        <Tool spare label="Fit to width" icon={<MoveHorizontal size={20} />} disabled={!doc || zoom === 1} onClick={() => setZoom(1)} />
        <Tool label="Turn" icon={<RotateCw size={20} />} disabled={!doc} onClick={() => setTurn((turn + 90) % 360)} />
        <Tip text="Download">
          <a className={p.tool} href={src} download aria-label={`Download ${name}`}>
            <Download size={20} />
          </a>
        </Tip>
      </div>
      <Scroll label={`${name}, page ${page}`} height={height}>
        {failed === src ? (
          <div className={p.viewerNote}>
            <p>This document could not be opened. It may be damaged, or the connection was lost.</p>
            <Button look="main" onClick={() => setAttempt(attempt + 1)}>
              Try again
            </Button>
          </div>
        ) : doc ? (
          <Page key={`${page} ${turn}`} doc={doc} number={page} zoom={zoom} turn={turn} mark={mark && mark.page === page && turn === 0 ? mark : null} />
        ) : (
          <p className={p.viewerNote} role="status">
            Opening the document
          </p>
        )}
      </Scroll>
    </section>
  );
}

const Tool = ({ label, icon, disabled, onClick, spare }: { /** Leaves first when there is little room. */ spare?: boolean; label: string; icon: React.ReactNode; disabled?: boolean; onClick: () => void }) => (
  <Tip text={label}>
    <button type="button" className={spare ? `${p.tool} ${p.spare}` : p.tool} aria-label={label} aria-disabled={disabled || undefined} onClick={() => !disabled && onClick()}>
      {icon}
    </button>
  </Tip>
);

function Page({ doc, number, zoom, turn, mark }: { doc: PDFDocumentProxy; number: number; zoom: number; turn: number; mark: ViewerProps['mark'] }) {
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const words = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    // The window we scroll in, because everything inside of it grows with the page.
    const el = frame.current;
    const around = el?.closest<HTMLElement>('[role="region"]');
    if (!el || !around) return;
    const style = getComputedStyle(el);
    const space = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
    const watch = new ResizeObserver(() => setWidth(Math.max(200, Math.floor(around.clientWidth - space))));
    watch.observe(around);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    const el = canvas.current;
    const layer = words.current;
    if (!el || !layer || !width) return;
    let gone = false;
    let stop: (() => void) | undefined;
    (async () => {
      const [pdfjs, page] = await Promise.all([load(), doc.getPage(number)]);
      if (gone) return;
      const rotation = (page.rotate + turn) % 360;
      const scale = (width * zoom) / page.getViewport({ scale: 1, rotation }).width;
      const view = page.getViewport({ scale, rotation });
      const sharp = Math.min(window.devicePixelRatio || 1, 2);
      // Drawn beside the screen first, so that what stands there stays until the new one is ready.
      const draw = (size: number) => {
        const sheet = document.createElement('canvas');
        sheet.width = Math.max(1, Math.floor(view.width * size));
        sheet.height = Math.max(1, Math.floor(view.height * size));
        const job = page.render({ canvas: sheet, viewport: view, transform: size === 1 ? undefined : [size, 0, 0, size, 0, 0] });
        return { job, show: async (soft: boolean) => { await job.promise; if (gone) return; el.width = sheet.width; el.height = sheet.height; el.style.width = `${Math.floor(view.width)}px`; el.style.height = `${Math.floor(view.height)}px`; el.getContext('2d')!.drawImage(sheet, 0, 0); el.dataset.soft = String(soft); } };
      };
      if (!el.dataset.soft) {
        const rough = draw(0.22);
        stop = () => rough.job.cancel();
        await rough.show(true);
        if (gone) return;
      }
      const fine = draw(sharp);
      // Real text on top of the picture, so it can be read aloud, searched and copied.
      layer.replaceChildren();
      layer.style.setProperty('--total-scale-factor', String(scale));
      const text = new pdfjs.TextLayer({ textContentSource: page.streamTextContent(), container: layer, viewport: view });
      stop = () => {
        fine.job.cancel();
        text.cancel();
      };
      await Promise.all([fine.show(false), text.render()]);
    })().catch((e: Error) => {
      if (!gone && e.name !== 'RenderingCancelledException' && e.name !== 'AbortException') throw e;
    });
    return () => {
      gone = true;
      stop?.();
    };
  }, [doc, number, zoom, turn, width]);

  return (
    <div ref={frame} className={p.desk}>
      <div className={`${p.page} lit`}>
        <canvas ref={canvas} aria-hidden="true" />
        {mark && <span className={p.mark} style={{ left: `${mark.x * 100}%`, top: `${mark.y * 100}%`, width: `${mark.w * 100}%`, height: `${mark.h * 100}%` }} />}
        <div ref={words} className={p.words} />
      </div>
    </div>
  );
}
