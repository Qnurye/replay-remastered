import { expect, it } from 'vitest';
import { appleMusicLink } from '../apple-music-link';

it.each([undefined, '', '  ', 'invalid', 'https://music.apple.com/', 'https://music.apple.com.example.org/song/1'])(
  'leaves no navigation target for %s', url => {
    expect(appleMusicLink(url)).toEqual({ role: 'link', 'aria-disabled': true });
  },
);

it.each(['https://music.apple.com/cn/song/101', 'https://music.apple.com/us/search?term=Song%20Artist'])(
  'keeps a working destination for %s', href => {
    expect(appleMusicLink(href)).toEqual({ href, target: '_blank', rel: 'noopener noreferrer' });
  },
);
