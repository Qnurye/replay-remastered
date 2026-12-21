import type { DemoScenarioId, DemoScenarioMeta } from '../types';
import { genreSamples, type GenreSampleId } from './genre-samples';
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
  ...(Object.keys(genreSamples) as GenreSampleId[]).map((id): DemoScenarioMeta => ({
    id, category: 'persona', title: genreSamples[id].title, subtitle: genreSamples[id].subtitle,
    accentHex: genreSamples[id].records[0][3],
  })),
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
  rock: {
    title: '老杨',
    artist: '路边野餐',
    album: '城南公路',
    bg: '#ff4b24',
    ribbon:
      'ff4b245664fbff4b24211e1da4492fff4b24f4cc4dff4b24262b4ff4cc4d211e1df4cc4d211e1d5664fb5664fbff4b24262b4f17161c262b4fff4b24211e1dff4b2417161ca4492fb8862ff4cc4d3e5a73e3e1d8211e1db8862fe3e1d8a4492f5664fbff4b24f4cc4de3e1d8211e1da4492fe3e1d8211e1de3e1d8262b4fe3e1d85664fb211e1d262b4fc2683fc2683f5664fbf4cc4dd6a5b35664fbe3e1d817161c17161c3e5a733e5a73f4cc4d5664fbff4b24b8862ff4cc4df4cc4dc2683fc2683f5664fba4492fb8862fe3e1d85664fbe3e1d8b8862f3e5a73211e1df4cc4d3e5a73b8862f211e1dc2683f3e5a73e3e1d8ff4b24d62f3cd6c39ab6c4cf1c24402d2a3286b6d9c9302c9fb7a1b5c99ac7b28ac96f2d6fcf973e6b3a2f3e2fff9f6ef2d16bd98a6cf4b6c2',
  },
  jazz: {
    title: 'After Five',
    artist: 'Ida Reed Trio',
    album: 'Table for Two',
    bg: '#20389f',
    ribbon:
      '20389fae341ef6ce4720389f1f2a331f2a3320389ff6ce47f2e4c32f4858ae341e17353a20389f4d5b3ae4dccb2f4858f6ce47ae341e3a3a38ae341ef2e4c3f6ce47f2e4c34d5b3af2e4c3ae341eae341e17353aae341e17353a17353a17353a20389f20389ff2e4c31f2a331f2a3320389f4d5b3af2e4c3e4dccbf2e4c36b7a4a20389ff2e4c33a3a38ae341ef6ce4717353a1f2a33f6ce47ae341e17353a4d5b3ae8e2d2e4dccb6b7a4af6ce47e4dccb4d5b3af6ce47f6ce47e4dccb4d5b3a17353af2e4c3e8e2d2ae341e17353a20389fe4dccbe4dccb6b7a4af6ce476b7a4af2e4c317353a20389f8faac2a8b4bdc96f2d4a4a63f7a541d98a6c0e2a477b5ea7b5c99ac7b28abcd4e626262c6b7a4af1c0b900a6a61f6f8bd76f55506b453a2f5be2c36b86b6d995c8dc',
  },
  hiphop: {
    title: 'No Signal',
    artist: 'Kid Archer',
    album: 'Day One',
    bg: '#f1ed30',
    ribbon:
      'f1ed304139bcf1ed304139bcf1ed30132a1f4139bcd95f23f1ed30d95f234d5b3ae0dfdc132a1fd95f23d95f232a1b3dc9302c4d5b3a4d5b3a4d5b3af1ed30132a1f2f4858d95f8ae0dfdcd95f231f2a33e0dfdc4139bc132a1fc9302c4139bcd95f23d95f234d5b3a132a1fd95f23f1ed30132a1fe0dfdc132a1ff1ed30f1ed30132a1ff1ed304139bc1f2a33e0dfdc4139bc1f2a33f1ed304139bc4139bc2f48584d5b3ad95f231f2a33e0dfdc132a1f4139bce0dfdc132a1fe6c84fd95f23e0dfdc1f2a33e0dfdc101418262b4f2e4a3f2b5a7a4a4a636b7a4a6c6f7d1c1c1c38343fe0b39a2f3e2fa8b4bd4a5d9a3e4f8cc2683f3b4c6b17161cefb0a8c4d65b5e6f63e0dfdca9d6e595c8dcd76f55574a803a2556e4dccbe0b878dca8cc25404ff0a94ba7896be8e2d2',
  },
  electronic: {
    title: 'Plateau',
    artist: 'Vera Strand',
    album: 'Plateau',
    bg: '#baff00',
    ribbon:
      'baff00ef88da181b251643e6baff00baff00ef88da181b25c9302cef88da181b251643e68c9eaaef88dae6c84f181b258c9eaa8c9eaaef88da181b25baff00c9302cef88dabaff001643e6ff6f61ff6f61baff008c9eaa1643e61643e6181b251643e6181b251643e6c5d1c01014188c9eaa1643e6d8d4cc181b258c9eaa25404fbaff008c9eaaef88dabaff00181b258c9eaaef88da1643e6ef88dabaff00baff00ff6f61ef88dad8d4cc8c9eaa181b251643e6e7b8d61f2a332d2a328c9eaa26262ce8e2d22f48586c519a95c8dc7d8c3aa9d6e5d0d3d0d6a5b36d57414a4a630f9c9cb9c7a5d98a6c183a566c6f7dc76d8e3e4f8cb8862f38507ae9d8a6c99563202020b85c8038343fdfe7fdf05a283e5a73e0b39ab2463cd62f3c4b3f726fcf97ff9f6e6b7a4a9ad0ec',
  },
  kpop: {
    title: 'Away',
    artist: 'HEARTSET',
    album: 'Mania',
    bg: '#ff77bd',
    ribbon:
      'ff77bde2e557e2e557ff77bdfb43357a3fa03d7dd8e2e5571796cf7a3fa0ff77bd8a64e0e2e557ff77bd3d7dd88a64e0e2e557ff77bd1796cf8a64e0fb4335e2e5571796cf1796cfe2e557fb4335e2e557e2e55714324a8a64e08a64e0fb4335e2e557ff77bd1796cffb43358a64e01796cfd98a6cd98a6c1796cf8ace00fb43358a64e08a64e0fb43358a64e0ff77bdfb43351796cf1796cfff77bdff77bdfb4335fb43351796cfa26b3f8a64e095c8dca7896b6fcf97f1c0b9ff77bddca8ccb2463c235a9c5b6b7fd7a6c41f2a33bcd4e62f4858262b4f4d5b3a355c4ba4492f8fa3b5a9d6e53b3b4f1f6f8b4fd1b93e6b3aa4492fa4492f17161c7fb7bee8e2d22d2a32e4dccb4b3f724d5b3ad76f554d5b3ad14b2fd0d3d09fb3ad86a8c43a2f5bd62f3c506b45f59f3a',
  },
  rnb: {
    title: 'Wish Well (Live)',
    artist: 'Ben Tide',
    album: 'Live in June',
    bg: '#581638',
    ribbon:
      '58163812212ee5d6ad12212e6c234412212e8b759f5816388b759f5816388b759f6c23448b759f5816382a1b3d12212e3d7dd85816386c23448b759f6c23448b759fe5d6ad6c234412212ee5d6ade5d6ad4d5b3a12212e8b759fe5d6add95f8a6c23445e6f63e5d6ad7a3fa05e6f63e5d6ad5816383d7dd85816384d5b3a5816387a3fa012212e5816388b759fe5d6ad4d5b3a4d5b3a12212e6c2344e5d6ad5816384d5b3a6c23446c23448b759f4d5b3ae5d6ad8ace006c234412212e12212ed3735ac96f2dd62f3c5b6b7f376a5c1c1c1c8b759ff59f3a355c4b8fa3b5e07a5f7a2e3b3e5a73e0b878c8a35b3e6b3ab5c99a4fd1b97b5ea74a5d9a3e4f8cf0a94b262b4fe4dccbf4acb72f48587fb7be1c4160574a80ff9f6e5b6b7fc2683f3a2f5b6d5741e8e2d2e9d8a6',
  },
  soundtrack: {
    title: '天台',
    artist: '白桥',
    album: '回南天',
    bg: '#b2cfda',
    ribbon:
      'b2cfda19344aeee7dc19344ab2cfda19344ab2cfda4442313a3a38e9875b19344ae4dccbeee7dce9e1cfb2cfdaeee7dcb2cfdae9875b4442316b7a4ab2cfda19344ab2cfda6b7a4a4442316b7a4ae9875b6b7a4a444231e9875be4dccbe4dccbeee7dce9e1cf19344ae9875b444231e9e1cf19344aeee7dc5b6b7fe9875be9875b6b7a4aeee7dce4dccbd0d3d0e4dccbe4dccbe9e1cf19344ae9875b5b6b7f19344a3a3a38b2cfda5b6b7fe9e1cfeee7dcb2cfda444231eee7dce9e1cfe4dccbe9875b444231e8e2d2e9e1cf4442315b6b7fe8e2d2b2cfda44423119344a444231e9875beee7dc5b6b7feee7dc6d57413b3b4f7fb7be8faac2c2683f2020208fa3b56c519a1c24407b5ea7101418a7896befb0a8f2d16b1f2a33f4c95dff8a7a9fb3adb6c4cff7a541d3735a',
  },
  cantopop: {
    title: '早晨',
    artist: '季晴',
    album: '夜車',
    bg: '#33204d',
    ribbon:
      '33204ddb4c56dc845933204d33204df1e1c7dc845933204d84ae9584ae958fa3b5dc8459db4c5686a8c4f1e1c7db4c56f1e1c733204d8fa3b533204ddc84597a2e3b84ae95dc8459db4c5684ae95b9c7a5db4c56f1e1c7f1e1c7db4c5633204ddc845917161c262b4fdc8459a4492ff1e1c7a4492f84ae9533204d262b4fdc8459dc845984ae95f1e1c7db4c56f1e1c7262b4f17161c8fa3b517161cdb4c56db4c5684ae9584ae9533204d84ae9517161cdb4c56a4492fdc845984ae95f1e1c7a4492f262b4fa4492ff1e1c7506b45a9d6e5574a80b85c80f7a54126262c33204d262b4fe6c84fdca8ccff8a7af59f3a3e5a736fcf97b8862fe7b8d6235a9c0f9c9c8faac2efb0a8c8a35b6b7a4ac96f2df2d16b2f2350d98a6c95c8dc7fb7bec7b28a9fb3ad5d7a924fd1b9',
  },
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
