import type { Locale } from './messages';

export interface ReportEntryCopy {
  title: string;
  warning: string;
  fullscreen: string;
  enter: string;
  skip: string;
}

export const reportEntry: Record<Locale, ReportEntryCopy> = {
  zh: {
    title: '观看提示',
    warning: '本报告包含动态色彩与光影切换，光敏性癫痫患者请谨慎观看。',
    fullscreen: '移动端全屏浏览体验更佳。',
    enter: '全屏进入',
    skip: '直接开始',
  },
  'zh-TW': {
    title: '觀看提示',
    warning: '本報告包含動態色彩與光影切換，光敏性癲癇患者請謹慎觀看。',
    fullscreen: '行動裝置全螢幕瀏覽體驗更佳。',
    enter: '全螢幕進入',
    skip: '直接開始',
  },
  en: {
    title: 'Before you start',
    warning: 'Shifting colors and light ahead. Take care if you have photosensitive epilepsy.',
    fullscreen: 'Best in full screen on mobile.',
    enter: 'Go full screen',
    skip: 'Just start',
  },
  ja: {
    title: 'ご覧になる前に',
    warning: '色と光が切り替わる演出があります。光過敏性てんかんの方はご注意ください。',
    fullscreen: 'スマホでは全画面がおすすめです。',
    enter: '全画面で開く',
    skip: 'そのまま始める',
  },
  ko: {
    title: '시청 안내',
    warning: '색과 빛이 바뀌는 연출이 있습니다. 광과민성 뇌전증이 있다면 주의하세요.',
    fullscreen: '모바일에서는 전체 화면을 권장합니다.',
    enter: '전체 화면으로',
    skip: '바로 시작',
  },
  fr: {
    title: 'Avant de commencer',
    warning: 'Couleurs et lumières changeantes. Prudence en cas d’épilepsie photosensible.',
    fullscreen: 'Meilleur en plein écran sur mobile.',
    enter: 'Plein écran',
    skip: 'Commencer',
  },
  es: {
    title: 'Antes de empezar',
    warning: 'Colores y luces cambiantes. Precaución si tienes epilepsia fotosensible.',
    fullscreen: 'Mejor a pantalla completa en el móvil.',
    enter: 'Pantalla completa',
    skip: 'Empezar ya',
  },
};
