import './lib/styles/fonts.css';
import './lib/styles/tokens.css';

import { mount } from 'svelte';
import App from './App.svelte';
import { watchFontFallbacks } from './lib/styles/font-loading';

const target = document.getElementById('app');

if (!target) {
  throw new Error('Root element #app not found');
}

if (document.fonts) {
  const stop = watchFontFallbacks(document.fonts);
  if (import.meta.hot) import.meta.hot.dispose(stop);
}

mount(App, { target });
