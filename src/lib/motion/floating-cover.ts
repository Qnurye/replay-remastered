export function createFloatingCover(src: string, background: string) {
  const shell = document.createElement('div');
  shell.setAttribute('aria-hidden', 'true');
  Object.assign(shell.style, {
    position: 'fixed',
    pointerEvents: 'none',
    overflow: 'hidden',
    borderRadius: 'var(--sleeve-radius)',
    background,
  });

  const image = document.createElement('img');
  image.alt = '';
  image.decoding = 'sync';
  if (src) image.src = src;
  Object.assign(image.style, { display: 'block', width: '100%', height: '100%', objectFit: 'cover' });
  shell.append(image);

  const glass = document.createElement('span');
  glass.className = 'cover-glass';
  shell.append(glass);
  return shell;
}
