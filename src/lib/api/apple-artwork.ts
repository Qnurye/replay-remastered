export function catalogImage(url: string) {
  if (!url.startsWith('https://')) return false;
  try {
    const image = new URL(url);
    return image.hostname.endsWith('.mzstatic.com') && !image.username && !image.password && !image.port;
  } catch {
    return false;
  }
}
