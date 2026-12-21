import './lib/styles/fonts.css';
import './lib/styles/tokens.css';

import { mount } from 'svelte';
import App from './App.svelte';
import { COVER_RADIUS_PERCENT } from './lib/cover-geometry';
import { watchFontFallbacks } from './lib/styles/font-loading';

const target = document.getElementById('app');

if (!target) {
  throw new Error('Root element #app not found');
}

if (document.fonts) {
  const stop = watchFontFallbacks(document.fonts);
  if (import.meta.hot) import.meta.hot.dispose(stop);
}

document.documentElement.style.setProperty('--sleeve-radius', `${COVER_RADIUS_PERCENT}%`);
mount(App, { target });
