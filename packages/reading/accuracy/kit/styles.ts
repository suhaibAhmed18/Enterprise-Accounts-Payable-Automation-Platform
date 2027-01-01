import type { ScanStyle } from './scan.js';

/** The ways a page can have been scanned. */
export const styles = {
  plain: { dpi: 200, noise: 4 },
  tilt: { dpi: 200, tilt: 1.3, noise: 10, blur: 0.6, jpeg: 60 },
  pale: { dpi: 200, tilt: -0.7, ink: 110, paper: 228, shade: 0.2, noise: 8, jpeg: 70 },
  fax: { dpi: 200, tilt: 0.5, specks: 0.002, hard: true, noise: 20 },
  fine: { dpi: 300, tilt: -2.2, noise: 8, jpeg: 80 },
  turned: { dpi: 200, turned: 90, tilt: 0.6, noise: 6 },
  down: { dpi: 200, turned: 180, noise: 6, jpeg: 50 },
} satisfies Record<string, ScanStyle>;

export type StyleName = keyof typeof styles;
export const styleNames = Object.keys(styles) as StyleName[];
