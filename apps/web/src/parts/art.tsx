import type { ReactNode } from 'react';
import s from './art.module.css';

/** Flat sheets of paper in the colors of the frame. Yellow, coral and sky stay out, because they always mean trouble. */
export type Scene = 'clear' | 'nothing' | 'search';

/** The end of a stack of work. People remember how something ended, so this is worth a moment. */
export const Finished = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className={s.finished} role="status">
    <svg viewBox="0 0 96 96" width="96" height="96" aria-hidden="true"><path className={s.fill} d="M0 0h96v96H0z" /><path className={s.big} d="M22 50l18 18 35-41" /></svg>
    <h2>{title}</h2>
    <p>{children}</p>
  </div>
);
const Lines = ({ x, y }: { x: number; y: number }) => <path className={s.line} d={`M${x + 11} ${y + 15}h26M${x + 11} ${y + 25}h36M${x + 11} ${y + 35}h36`} />;

export function Art({ scene }: { scene: Scene }) {
  return (
    <svg className={s.art} viewBox="0 0 168 112" width="168" height="112" aria-hidden="true">
      {scene === 'clear' && (
        <>
          <g className={s.one}><path className={s.back} d="M14 30h58v72H14z" /></g>
          <g className={s.two}><path className={s.sheet} d="M34 18h58v72H34z" /><Lines x={34} y={18} /></g>
          <g className={s.three}><path className={s.block} d="M78 34h76v76H78z" /><path className={s.check} d="M96 73l14 14 27-31" /></g>
        </>
      )}
      {scene === 'nothing' && (
        <>
          <g className={s.three}><path className={s.sheet} d="M52 6h62v66H52z" /><Lines x={52} y={6} /></g>
          <path className={s.block} d="M12 56h42l10 16h40l10-16h42v50H12z" />
        </>
      )}
      {scene === 'search' && (
        <>
          <g className={s.one}><path className={s.back} d="M22 8h62v84H22z" /></g>
          <g className={s.two}><path className={s.sheet} d="M38 18h62v84H38z" /><Lines x={38} y={18} /></g>
          <g className={s.three}><path className={s.handle} d="M124 80l22 24" /><circle className={s.glass} cx="108" cy="62" r="24" /></g>
        </>
      )}
    </svg>
  );
}
