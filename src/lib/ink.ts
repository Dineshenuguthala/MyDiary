import type { InkColor } from '../types/diary';

export interface InkSpec {
  id: InkColor;
  label: string;
  /** Dried ink color on aged paper */
  color: string;
  /** Fresh wet ink sheen before drying */
  wetColor: string;
  /** Bottle glass highlight tint */
  bottleAccent: string;
  /** Subtle pooling halo */
  halo: string;
}

export const INK_PALETTE: Record<InkColor, InkSpec> = {
  'blue-black': {
    id: 'blue-black',
    label: 'Blue-Black',
    color: '#172540',
    wetColor: '#253f70',
    bottleAccent: '#1f3660',
    halo: 'rgba(23, 37, 64, 0.16)',
  },
  black: {
    id: 'black',
    label: 'Lamp Black',
    color: '#181715',
    wetColor: '#2e2b27',
    bottleAccent: '#252320',
    halo: 'rgba(24, 23, 21, 0.16)',
  },
  'dark-brown': {
    id: 'dark-brown',
    label: 'Walnut Sepia',
    color: '#3c2416',
    wetColor: '#5c3620',
    bottleAccent: '#4b2d1b',
    halo: 'rgba(60, 36, 22, 0.16)',
  },
};

/** Fixed logical book dimensions for deterministic cross-device pagination */
export const BOOK_METRICS = {
  pageWidth: 520,
  pageHeight: 700,
  writingWidth: 416,
  /** 21 ruled lines x 24px = 504px exact baseline alignment */
  writingHeight: 504,
  lineHeight: 24,
  linesPerPage: 21,
} as const;

/** Sleeker outer bezel for single-page mobile portrait so writing text appears larger */
export const PORTRAIT_BOOK_METRICS = {
  pageWidth: 456,
  pageHeight: 626,
  boardWidth: 472,
  boardHeight: 642,
} as const;
