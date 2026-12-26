import { REPORT_YEAR } from '../lib/season';

export const locales = {
  zh: { prefix: '', lang: 'zh-CN', hreflang: 'zh-Hans', og: 'zh_CN', label: '简体' },
  'zh-TW': { prefix: '/zh-hant', lang: 'zh-TW', hreflang: 'zh-Hant', og: 'zh_TW', label: '繁體' },
  en: { prefix: '/en', lang: 'en', hreflang: 'en', og: 'en_US', label: 'English' },
};

export type Language = keyof typeof locales;
export const languages = Object.keys(locales) as Language[];

interface PageCopy {
  label: string;
  title: string;
  summary: string;
  hint?: string;
}

interface Page extends Record<Language, PageCopy> {
  path: string;
}

export const pages = {
  index: {
    path: '/guides/',
    zh: {
      label: '指南与工具',
      title: 'Apple Music Replay 指南与工具',
      summary: '找回历年歌单，做一张双面唱片海报。挑五首常听的歌，还能算算你的音乐年龄。',
    },
    'zh-TW': {
      label: '指南與工具',
      title: 'Apple Music 音樂回憶指南與工具',
      summary: '找回歷年播放列表，把年度排行榜做成雙面唱片海報。挑五首常聽的歌，還能算算你的音樂年齡。',
    },
    en: {
      label: 'Guides & tools',
      title: 'Apple Music Replay guides & tools',
      summary: 'Find past playlists, make a two-sided poster, or work out your listening age with five songs.',
    },
  },
  replay: {
    path: '/guides/apple-music-replay/',
    zh: {
      label: '在哪里看年度报告？',
      hint: '查看月榜，找回历年歌单。',
      title: `Apple Music Replay ${REPORT_YEAR} 年度报告在哪看？`,
      summary: '打开 Apple 的「音乐回忆」，查看听歌分钟数、月榜和历年歌单。',
    },
    'zh-TW': {
      label: '年度回顧在哪裡看？',
      hint: '查看月榜，找回歷年播放列表。',
      title: `Apple Music 音樂回憶 ${REPORT_YEAR} 在哪裡看？`,
      summary: '開啟 Apple Music 的「音樂回憶」，查看聆聽分鐘數、每月排行榜和歷年播放列表。',
    },
    en: {
      label: 'Find your Apple Music Replay',
      hint: 'Monthly charts and past playlists.',
      title: `How to find your Apple Music Replay ${REPORT_YEAR}`,
      summary: 'See your listening minutes, monthly charts, and playlists from past years in Apple Music.',
    },
  },
  history: {
    path: '/guides/apple-music-history/',
    zh: {
      label: '导出 Apple Music 播放历史',
      hint: '申请数据副本，选对 ZIP 或 CSV。',
      title: 'Apple Music 播放历史怎么导出？',
      summary: '向 Apple 申请数据副本，用 ZIP 或 CSV 查听歌天数、连续收听纪录和每首歌的播放次数。',
    },
    'zh-TW': {
      label: '匯出 Apple Music 播放紀錄',
      hint: '向 Apple 申請資料，選對 ZIP 或 CSV。',
      title: '如何匯出 Apple Music 播放紀錄？',
      summary: '向 Apple 申請資料拷貝，用 ZIP 或 CSV 查看聆聽天數、最長連續紀錄和每首歌的播放次數。',
    },
    en: {
      label: 'Export your listening history',
      hint: 'Request your data and pick a file.',
      title: 'How to export and read your Apple Music listening history',
      summary: 'Request a copy from Apple and use a ZIP or CSV to see listening days, streaks, and play counts by song.',
    },
  },
  poster: {
    path: '/guides/replay-poster/',
    zh: {
      label: '制作双面唱片海报',
      hint: '榜首在正面，背面是哪一首？',
      title: '用 Apple Music 做双面唱片海报',
      summary: '正面放听得最多的歌。翻到背面，看看哪首歌最接近你的歌单平均年份。',
    },
    'zh-TW': {
      label: '製作雙面唱片海報',
      hint: '第一名在正面，背面是哪首歌？',
      title: '用 Apple Music 做雙面唱片海報',
      summary: '正面是你最常聽的歌。翻到背面，看看哪首歌最接近整張榜單的平均年份。',
    },
    en: {
      label: 'Make a two-sided poster',
      hint: 'Which song gets the B-side?',
      title: 'Make a two-sided poster from your Apple Music Replay',
      summary: 'Your most played song gets the A-side. Flip the record to find the song closest to the average year of your chart.',
    },
  },
  time: {
    path: '/tools/listening-time/',
    zh: {
      label: '听歌时长换算',
      hint: '把总分钟数换成天数和日均时长。',
      title: '听歌时长换算器',
      summary: '把 Apple Music Replay 的总分钟数换成小时、天数和每天平均听歌时长。',
    },
    'zh-TW': {
      label: '換算聽歌時間',
      hint: '算出總天數和每天平均聽多久。',
      title: '聽歌時間換算器',
      summary: '把 Apple Music 音樂回憶的聆聽分鐘數換算成小時、天數和每天平均聽歌時間。',
    },
    en: {
      label: 'Convert listening minutes',
      hint: 'Hours, days, and daily averages.',
      title: 'Listening time calculator',
      summary: 'Convert your Apple Music Replay minutes into hours, days, and average listening time per day.',
    },
  },
  age: {
    path: '/tools/listening-age/',
    zh: {
      label: '音乐年龄计算器',
      hint: '用五首歌的发行年份试算。',
      title: '音乐年龄计算器',
      summary: '输入至少五首常听歌曲的发行年份，看看你的歌单今年几岁。',
    },
    'zh-TW': {
      label: '音樂年齡計算機',
      hint: '用五首歌的發行年份試算。',
      title: '音樂年齡計算機',
      summary: '輸入至少五首常聽歌曲的發行年份，看看你的播放列表今年幾歲。',
    },
    en: {
      label: 'Calculate listening age',
      hint: 'Try it with five release years.',
      title: 'Listening age calculator',
      summary: 'Enter release years for at least five songs you play often to see how old your music taste is.',
    },
  },
} satisfies Record<string, Page>;

export type PageId = keyof typeof pages;
export const guides = ['replay', 'history', 'poster'] as const;
export const tools = ['time', 'age'] as const;

export function pagePath(id: PageId, language: Language) {
  return locales[language].prefix + pages[id].path;
}
