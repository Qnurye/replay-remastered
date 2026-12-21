import type { DemoScenarioId, DemoScenarioMeta } from '../types';
import type { SampleId } from '../season';
import { derivePalette, generateArtwork, hashString } from './artwork-generator';

export const DEMO_SCENARIOS: DemoScenarioMeta[] = [
  {
    id: 'curator-2026',
    category: 'persona',
    title: '什么都听',
    subtitle: '从摇滚、爵士到现代古典，曲风多样',
    accentHex: '#b8862f',
  },
  {
    id: 'classical-archivist',
    category: 'persona',
    title: '古典乐迷',
    subtitle: '古典和配乐为主，同一作品有多种演绎',
    accentHex: '#7e8f99',
  },
  {
    id: 'singles-chaser',
    category: 'persona',
    title: '爱听新歌',
    subtitle: '电子、独立流行与另类 R&B，一半以上是今年的新歌',
    accentHex: '#ff6f61',
  },
  {
    id: 'catalog-favorites',
    category: 'persona',
    title: '爱听老歌',
    subtitle: '从七八十年代的电子乐到九十年代的摇滚',
    accentHex: '#e6c84f',
  },
  {
    id: 'edge-empty',
    category: 'edge',
    title: '无年度数据',
    subtitle: '榜单为空时的提示页',
    accentHex: '#8a8178',
  },
  {
    id: 'edge-sparse',
    category: 'edge',
    title: '听歌较少（6 首）',
    subtitle: '仅 6 首歌、2 张专辑、3 位艺人的精简版',
    accentHex: '#5b6b7f',
  },
  {
    id: 'edge-outdated-year',
    category: 'edge',
    title: '往年榜单（2024）',
    subtitle: '当年数据尚未发布，展示 2024 年记录',
    accentHex: '#c2683f',
  },
  {
    id: 'edge-auth-error',
    category: 'edge',
    title: '授权取消',
    subtitle: '关闭 Apple Music 登录窗口后的提示页',
    accentHex: '#a4492f',
  },
];

interface PreviewSpec {
  title: string;
  artist: string;
  album: string;
  bg: string;
  ribbon: string;
}

const PREVIEW_SPECS: Record<SampleId, PreviewSpec> = {
  'catalog-favorites': {
    title: 'Sports Men',
    artist: '細野晴臣',
    album: 'Philharmony',
    bg: '#e6c84f',
    ribbon:
      'e6c84f2f48582f4858e8e2d2d6a5b39c3d2fe8e2d2d9b04f9c3d2f355c4b17161c1f2a33c9302cc9302c1f2a33d98a6cf0ece29fb3ad262b4f17161c40243ad9b04f25404fb9c7a54d5b3a4d5b3a0d11174d5b3a262b4f1f2a3340243a3a3a3886a8c4262b4f5e4b6b7a2e3b10141817161c3e5a738fa3b5d7cfbf4d5b3ae2dfd6d7cfbfa4492f4d5b3a17161c0d1117262b4f0d1117f0ece23b4a3fc2683fc2683ff0ece240243a8fa3b540243a8fa3b5e2dfd6d7cfbff0ece25e6f63a4492fe2dfd65e6f633e5a733e5a73a4492fa4492ff0ece2a4492f9fb3add7cfbf40243a1f2a3340243a262b4fc2683ff0ece24d5b3ac2683f5e4b6bd7cfbf3e5a73c7b28ac5d1c0d98a6cd7cfbf3e5a7340243ad7cfbf3a3a38f0ece2c2683f9fb3ad3e5a73d7cfbf9fb3ad1f2a33',
  },
  'curator-2026': {
    title: 'Feather',
    artist: 'Nujabes',
    album: 'Modal Soul',
    bg: '#4d5b3a',
    ribbon:
      '4d5b3ab8862fe4dccb6b7a4ae4dccbb8862fa4492fe4dccb262b4f262b4fa7896b6b7a4a4d5b3aa4492f38507aa4492f6b7a4a5b6b7f4d5b3a6b7a4a1f2a33e4dccbb8862fb8862f6b7a4a262b4fc2683f3a3a38a4492fd0d3d08fa3b5e4dccb1f2a33b8862fe9d8a63e5a735e6f63d98a6c1c2440262b4f3e5a733e5a73e4dccb4d5b3ab9c7a5c2683f86a8c4b8862f1f2a3317161c9fb3ad9fb3ad262b4fc2683f3a3a38a4492f17161cc2683f4d5b3a5b6b7fc2683f506b453e5a73d98a6c5e6f63c7b28a4d5b3a1f2a333e5a732e4a3f5b6b7fe4dccb8fa3b547566e3e5a7317161c5b6b7f1f2a339fb3ad2f48585b6b7f7a2e3b355c4be8e2d217161c9fb3ade8e2d2e0b878d6a5b38fa3b5101418e6c84fc5d1c03b4c6bd3735ac9302c25404fc9b99a2f4858c9302c',
  },
  'classical-archivist': {
    title: 'Goldberg Variations, BWV 988: Variation 1',
    artist: 'Glenn Gould',
    album: 'Bach: The Goldberg Variations, BWV 988 (1981 Recording)',
    bg: '#d7cfbf',
    ribbon:
      'd7cfbf2c3f5c40243ad7cfbfd7cfbfe9e1cfe9e1cfd7cfbf40243ae9e1cfe9e1cf7e8f99d7cfbff0ece21e3a3ad7cfbfb25d3b1e3a3a7e8f990f1a24e9e1cf2c3f5cf0ece21e3a3a40243a7e8f997e8f99d7cfbf40243a2c3f5c7e8f99b25d3b40243a7e8f99e9e1cf0f1a247e8f992c3f5cd7cfbf2c3f5c1e3a3ab25d3bb25d3b0f1a240f1a242c3f5c29314d2c3f5c1f355029314db25d3bf0ece2f0ece240243a29314d2c3f5c29314d0f1a24d9b04fe2dfd6d9b04f29314d141414e9e1cf5e4b6b9c3d2f0f1a24f0ece21414141e3a3a1e3a3a1e3a3a40243af0ece2b25d3be7d9c429314d0d1117cbb38ca6b0a07e8f99f0ece2a9bfd19c3d2f0d1117a9bfd122303f556b45e2dfd6cfd8dccfd8dc141414cbb38c0d11173b4a3fe2dfd6cbb38c5e4b6be7d9c4556b45',
  },
  'singles-chaser': {
    title: 'Northbound',
    artist: 'Hollow Pines',
    album: 'Northbound - Single',
    bg: '#2f5d50',
    ribbon:
      '2f5d5095c8dcff8a7adfe7fdd62f3c00a6a6f59f3a376a5c7fb7be1c416038343fff9f6e6c519ac76d8e7b5ea7e07a5f0f9c9c5f6270b5c99ad7a6c4202020dca8ccbcd4e68faac2f4c95d86b6d95d7a92e7b8d64b3f724a4a631d4e896fcf974fd1b93e6b3a1f6f8b3b3b4fc96f2d6c6f7dc4d65bf4b6c2a8b4bdd14b2ff1c0b9e63946f0a94bff6f619fb7a126262c0e2a47d76f55d65a8c1c1c1c6d5741efb0a8e0b39a9ad0ecff6f61e86a3a5c3d7a3a2f5b183a56d4a373b85c802a1b3d574a80ff6f613a25565be0c87a3fa0d8d4ccc99563e2c36bf05a28d8d4ccf2d16b2f3e2ff4acb72d2a323d7dd814324af7a541235a9ca9d6e54a5d9ac8a35b2f2350527c88a26b3f7a3fa03d7dd83e4f8ce8e0d01d1d22d6c39a7d8c3a8ace00b2463cd95f8ab6c4cf2b5a7a',
  },
};

export interface LandingPreview {
  coverUrl: string;
  title: string;
  ribbon: string[];
}

const previewCache = new Map<SampleId, LandingPreview>();

function unpackRibbon(packed: string): string[] {
  const colors: string[] = [];
  for (let i = 0; i < packed.length; i += 6) {
    colors.push(`#${packed.slice(i, i + 6)}`);
  }
  return colors;
}

export function getLandingPreview(selectedScenarioId: DemoScenarioId): LandingPreview {
  const id = (Object.hasOwn(PREVIEW_SPECS, selectedScenarioId) ? selectedScenarioId : 'curator-2026') as SampleId;
  const cached = previewCache.get(id);
  if (cached) return cached;
  const spec = PREVIEW_SPECS[id];
  const key = `${spec.artist}/${spec.album}`;
  const palette = derivePalette(spec.bg);
  const preview: LandingPreview = {
    coverUrl: generateArtwork(hashString(key), spec.album.replace(/ - Single$/, ''), spec.artist, palette),
    title: spec.title,
    ribbon: unpackRibbon(spec.ribbon),
  };
  previewCache.set(id, preview);
  return preview;
}
