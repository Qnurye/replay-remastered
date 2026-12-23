import './lib/styles/fonts.css';
import './lib/styles/tokens.css';

import { mount } from 'svelte';
import App from './App.svelte';
import { startErrorTracking } from './lib/web-signals';
import { COVER_RADIUS_PERCENT, RAIL_CELL_RADIUS } from './lib/cover-geometry';
import { watchFontFallbacks } from './lib/styles/font-loading';

const stopErrors = startErrorTracking();
if (import.meta.hot && stopErrors) import.meta.hot.dispose(stopErrors);

const target = document.getElementById('app');

if (!target) {
  throw new Error('Root element #app not found');
}

if (document.fonts) {
  const stop = watchFontFallbacks(document.fonts);
  if (import.meta.hot) import.meta.hot.dispose(stop);
}

document.documentElement.style.setProperty('--sleeve-radius', `${COVER_RADIUS_PERCENT}%`);
document.documentElement.style.setProperty('--rail-cell-radius', `${RAIL_CELL_RADIUS}px`);
mount(App, { target });
