import type { Locale } from './messages';

export interface ReportEntryCopy {
  title: string;
  warning: string;
  fullscreen: string;
  enter: string;
  skip: string;
  start: string;
  iosTip: string;
  listen: string;
  connectToListen: string;
  noPreviews: string;
}

export const reportEntry: Record<Locale, ReportEntryCopy> = {
  zh: {
    title: '观看提示',
    warning: '本报告包含动态色彩与光影切换，光敏性癫痫患者请谨慎观看。',
    fullscreen: '移动端全屏浏览体验更佳。',
    enter: '全屏进入',
    skip: '直接开始',
    start: '开始观看',
    iosTip: '为获得更好的观看体验，可在 Safari 中隐藏工具栏，或将本页添加到主屏幕。',
    listen: '开启音乐',
    connectToListen: '连接 Apple Music 后可以试听。',
    noPreviews: '这首歌暂时无法试听。',
  },
  'zh-TW': {
    title: '觀看提示',
    warning: '本報告包含動態色彩與光影切換，光敏性癲癇患者請謹慎觀看。',
    fullscreen: '行動裝置全螢幕瀏覽體驗更佳。',
    enter: '全螢幕進入',
    skip: '直接開始',
    start: '開始觀看',
    iosTip: '為獲得更好的觀看體驗，可在 Safari 隱藏工具列，或將此頁加入主畫面。',
    listen: '開啟音樂',
    connectToListen: '連接 Apple Music 後可以試聽。',
    noPreviews: '這首歌暫時無法試聽。',
  },
  en: {
    title: 'Before you start',
    warning: 'Shifting colors and light ahead. Take care if you have photosensitive epilepsy.',
    fullscreen: 'Best in full screen on mobile.',
    enter: 'Go full screen',
    skip: 'Just start',
    start: 'Start',
    iosTip: 'For a better view, hide the toolbar in Safari or add this page to your Home Screen.',
    listen: 'Turn on music',
    connectToListen: 'Connect Apple Music to hear previews.',
    noPreviews: 'No preview is available here.',
  },
  ja: {
    title: 'ご覧になる前に',
    warning: '色と光が切り替わる演出があります。光過敏性てんかんの方はご注意ください。',
    fullscreen: 'スマホでは全画面がおすすめです。',
    enter: '全画面で開く',
    skip: 'そのまま始める',
    start: '始める',
    iosTip: 'より快適に見るには、Safari でツールバーを隠すか、このページをホーム画面に追加してください。',
    listen: '音楽をオンにする',
    connectToListen: 'Apple Music に接続すると試聴できます。',
    noPreviews: 'ここでは試聴できません。',
  },
  ko: {
    title: '시청 안내',
    warning: '색과 빛이 바뀌는 연출이 있습니다. 광과민성 뇌전증이 있다면 주의하세요.',
    fullscreen: '모바일에서는 전체 화면을 권장합니다.',
    enter: '전체 화면으로',
    skip: '바로 시작',
    start: '시작하기',
    iosTip: '더 편하게 보려면 Safari에서 도구 막대를 가리거나 이 페이지를 홈 화면에 추가하세요.',
    listen: '음악 켜기',
    connectToListen: 'Apple Music에 연결하면 미리들을 수 있습니다.',
    noPreviews: '여기서는 미리 들을 수 없습니다.',
  },
  fr: {
    title: 'Avant de commencer',
    warning: 'Couleurs et lumières changeantes. Prudence en cas d’épilepsie photosensible.',
    fullscreen: 'Meilleur en plein écran sur mobile.',
    enter: 'Plein écran',
    skip: 'Commencer',
    start: 'Commencer',
    iosTip: 'Pour en profiter pleinement, masquez la barre d’outils de Safari ou ajoutez la page à l’écran d’accueil.',
    listen: 'Activer la musique',
    connectToListen: 'Connectez Apple Music pour écouter des extraits.',
    noPreviews: 'Aucun extrait disponible ici.',
  },
  es: {
    title: 'Antes de empezar',
    warning: 'Colores y luces cambiantes. Precaución si tienes epilepsia fotosensible.',
    fullscreen: 'Mejor a pantalla completa en el móvil.',
    enter: 'Pantalla completa',
    skip: 'Empezar ya',
    start: 'Empezar',
    iosTip: 'Para verlo mejor, oculta la barra de herramientas de Safari o añade la página a la pantalla de inicio.',
    listen: 'Activar la música',
    connectToListen: 'Conecta Apple Music para escuchar fragmentos.',
    noPreviews: 'No hay fragmentos disponibles aquí.',
  },
};
