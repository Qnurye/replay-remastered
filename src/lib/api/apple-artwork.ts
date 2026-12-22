export function catalogImage(url: string) {
  if (!url.startsWith('https://')) return false;
  try {
    const image = new URL(url);
    return image.hostname.endsWith('.mzstatic.com') && !image.username && !image.password && !image.port;
  } catch {
    return false;
  }
}

export function artworkThumb(url: string, pixels = 192) {
  if (!url.includes('.mzstatic.com/')) return url;
  return url.replace(/\/\d+x\d+(\w*)\.(jpe?g|png|webp)(\?.*)?$/i, `/${pixels}x${pixels}$1.$2$3`);
}
