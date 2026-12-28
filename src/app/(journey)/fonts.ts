import localFont from 'next/font/local';

/** The big word at each stop: a poster grotesque, capitals only. */
export const wordFont = localFont({
  src: './fonts/big-shoulders-display-latin-900-normal.woff2',
  weight: '900',
  variable: '--font-word',
  fallback: ['Impact', 'Haettenschweiler', 'Arial Narrow', 'sans-serif'],
});

/** Everything you read, in the manner of Swiss road and trail signs. */
export const signFont = localFont({
  src: [
    { path: './fonts/encode-sans-semi-condensed-latin-400-normal.woff2', weight: '400' },
    { path: './fonts/encode-sans-semi-condensed-latin-500-normal.woff2', weight: '500' },
    { path: './fonts/encode-sans-semi-condensed-latin-600-normal.woff2', weight: '600' },
  ],
  variable: '--font-sign',
  fallback: ['Frutiger', 'Segoe UI', 'sans-serif'],
});
