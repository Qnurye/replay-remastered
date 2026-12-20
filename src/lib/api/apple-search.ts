export function appleSearchUrl(query: string) {
  return `https://music.apple.com/search?term=${encodeURIComponent(query)}`;
}
