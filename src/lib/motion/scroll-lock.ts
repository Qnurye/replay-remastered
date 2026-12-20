type Release = () => void;
type Override = [element: HTMLElement, property: string, value: string];

export function createScrollLock(freeze: () => Release) {
  let holders = 0;
  let thaw: Release | null = null;

  return function acquire(): Release {
    holders += 1;
    if (holders === 1) thaw = freeze();
    let released = false;
    return () => {
      if (released) return;
      released = true;
      holders -= 1;
      if (holders > 0) return;
      thaw?.();
      thaw = null;
    };
  };
}

function freezeDocument(): Release {
  const { documentElement: root, body } = document;
  const gutter = Math.max(0, window.innerWidth - root.clientWidth);
  const overrides: Override[] = [
    [root, 'overflow', 'hidden'],
    [root, 'overscroll-behavior', 'none'],
    [body, 'overflow', 'hidden'],
    [body, 'overscroll-behavior', 'none'],
  ];
  if (gutter > 0) {
    const padding = parseFloat(getComputedStyle(body).paddingRight) || 0;
    overrides.push([body, 'padding-right', `${padding + gutter}px`]);
  }

  const saved = overrides.map(([element, property]) => ({
    element,
    property,
    value: element.style.getPropertyValue(property),
    priority: element.style.getPropertyPriority(property),
  }));
  for (const [element, property, value] of overrides) element.style.setProperty(property, value);

  return () => {
    for (const { element, property, value, priority } of saved) {
      if (value) element.style.setProperty(property, value, priority);
      else element.style.removeProperty(property);
    }
  };
}

export const lockScroll = createScrollLock(() => (typeof document === 'undefined' ? () => {} : freezeDocument()));
