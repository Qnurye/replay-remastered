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
      summary: '查看历年歌单，导出 Apple Music 播放历史。用听歌分钟数算日均时长，或用五首歌的发行年份算音乐年龄。',
    },
    'zh-TW': {
      label: '指南與工具',
      title: 'Apple Music 音樂回憶指南與工具',
      summary: '查詢歷年播放列表，匯出 Apple Music 播放紀錄。用聆聽分鐘數算出每天平均聽多久，或用五首歌的發行年份試算音樂年齡。',
    },
    en: {
      label: 'Guides & tools',
      title: 'Apple Music Replay guides & tools',
      summary: 'Find past Replay playlists and export your listening history. Calculate daily listening time or estimate your listening age with five songs.',
    },
  },
  replay: {
    path: '/guides/apple-music-replay/',
    zh: {
      label: '查看年度报告',
      hint: '往年的歌单也在「音乐回忆」里。',
      title: `Apple Music Replay ${REPORT_YEAR} 年度报告在哪看？`,
      summary: '在 Apple Music 主页找到「音乐回忆」，切换年份或保存往年的歌单。找不到榜单时，检查设备上的听歌历史设置。',
    },
    'zh-TW': {
      label: '查看年度回顧',
      hint: '往年的播放列表也在「音樂回憶」裡。',
      title: `Apple Music 音樂回憶 ${REPORT_YEAR} 在哪裡看？`,
      summary: '在 Apple Music 首頁找到「音樂回憶」，切換年份或儲存歷年播放列表。找不到排行榜時，檢查裝置的聆聽記錄設定。',
    },
    en: {
      label: 'Find your Replay',
      hint: 'Switch years or save an old playlist.',
      title: `How to find your Apple Music Replay ${REPORT_YEAR}`,
      summary: 'Find Replay in Apple Music, switch years and save an old playlist. If Replay is missing, check the listening history setting on each device.',
    },
  },
  history: {
    path: '/guides/apple-music-history/',
    zh: {
      label: '导出 Apple Music 播放历史',
      hint: '一个 ZIP 里有好几份 CSV，选哪份？',
      title: 'Apple Music 播放历史怎么导出？',
      summary: '向 Apple 申请播放历史，分清 ZIP 里的四种 CSV，查出一年里有多少天听过歌。',
    },
    'zh-TW': {
      label: '匯出 Apple Music 播放紀錄',
      hint: 'ZIP 裡有好幾份 CSV，該選哪份？',
      title: '如何匯出 Apple Music 播放紀錄？',
      summary: '向 Apple 申請播放紀錄，了解 ZIP 裡四種 CSV 的差別，查出一年有幾天在聽歌。',
    },
    en: {
      label: 'Export your listening history',
      hint: 'Which CSV in the ZIP has your plays?',
      title: 'How to export your Apple Music listening history',
      summary: 'Request your data from Apple. Learn which of the four CSV files shows how often you played a song and which days you listened.',
    },
  },
  poster: {
    path: '/guides/replay-poster/',
    zh: {
      label: '制作双面唱片海报',
      hint: '为什么背面是第 91 名？',
      title: '用 Apple Music 做双面唱片海报',
      summary: '用年度榜制作唱片海报。正面是第一名，背面按歌曲年份选。两面都能单独存成 PNG。',
    },
    'zh-TW': {
      label: '製作雙面唱片海報',
      hint: '為什麼背面是第 91 名？',
      title: '用 Apple Music 做雙面唱片海報',
      summary: '把年度排行榜做成唱片海報。正面是第一名，背面依歌曲年份挑選。兩面都能分別存成 PNG。',
    },
    en: {
      label: 'Make a two-sided poster',
      hint: 'Why is number 91 on the B-side?',
      title: 'Make a two-sided poster from your Apple Music Replay',
      summary: 'The top song on your chart goes on the A-side. See how Remastered picks the B-side and save each side as a PNG.',
    },
  },
  time: {
    path: '/tools/listening-time/',
    zh: {
      label: '听歌时长换算',
      hint: '37,895 分钟，平均每天听多久？',
      title: '听歌时长换算器',
      summary: '填入 Apple Music Replay 上的总分钟数，算算平均每天听多久。',
    },
    'zh-TW': {
      label: '換算聽歌時間',
      hint: '37,895 分鐘，平均每天聽多久？',
      title: '聽歌時間換算器',
      summary: '輸入 Apple Music「音樂回憶」的總分鐘數，算出每天平均聽多久。',
    },
    en: {
      label: 'Convert listening minutes',
      hint: 'What does 37,895 minutes work out to per day?',
      title: 'Listening time calculator',
      summary: 'Enter the minutes on your Apple Music Replay to see your daily average and total time in days and hours.',
    },
  },
  age: {
    path: '/tools/listening-age/',
    zh: {
      label: '音乐年龄计算器',
      hint: '输入五首歌的发行年份。',
      title: '音乐年龄计算器',
      summary: '填入常听歌曲的发行年份，至少五首。',
    },
    'zh-TW': {
      label: '音樂年齡計算機',
      hint: '輸入五首歌的發行年份。',
      title: '音樂年齡計算機',
      summary: '輸入常聽歌曲的發行年份，至少五首。',
    },
    en: {
      label: 'Calculate listening age',
      hint: 'Use the release years of five songs.',
      title: 'Listening age calculator',
      summary: 'Enter the release years of at least five songs you play often.',
    },
  },
} satisfies Record<string, Page>;

export type PageId = keyof typeof pages;
export const guides = ['replay', 'history', 'poster'] as const;
export const tools = ['time', 'age'] as const;

export function pagePath(id: PageId, language: Language) {
  return locales[language].prefix + pages[id].path;
}
