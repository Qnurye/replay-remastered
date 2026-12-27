export function appleMusicLink(url?: string) {
  const href = url?.trim();
  if (!href || !/^https:\/\/(music|itunes)\.apple\.com\/[^/?#\s]/i.test(href)) {
    return { role: 'link', 'aria-disabled': true } as const;
  }
  return { href, target: '_blank', rel: 'noopener noreferrer' } as const;
}
