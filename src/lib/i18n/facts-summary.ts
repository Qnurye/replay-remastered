import { historyCountLabel, historyDates, historyNote } from '../history-summary';
import { formatNumber, isZhLocale, t } from './index';
import type { Locale } from './messages';
import type { ReplayReport, SlideId } from '../types';

interface FactsSummaryCopy {
  source: Record<ReplayReport['source'], string>;
  chapters: Record<SlideId, string>;
  history: string;
}

export interface FactsSummary {
  paragraphs: string[];
  history: string | null;
}

export const factsSummaryCopy: Record<Locale, FactsSummaryCopy> = {
  zh: {
    source: {
      'apple-music': '榜单直接取自你的 Apple Music Replay 年榜，所有计算都在浏览器里完成。',
      local: '榜单按导入记录中的次数排序，次数相同时看收听时长。排名在本机计算。',
      demo: '这是一份示例报告，用固定的模拟榜单演示排版与计算。',
    },
    chapters: {
      'color-ribbon': '每道颜色对应一首歌的封面底色，按名次排列。',
      'top-song': '年度第一就是榜单首位。名次只代表先后，不代表播放次数或时长。',
      'top-songs': '前十首各放一遍。最长曲时长除以最短曲时长，取整得出次数。',
      'artists-albums': '统计前 50 首里属于同一艺人或专辑的歌，再按专辑名和艺人对照专辑榜前十。',
      'release-era': '年份依次取创作年、标题里的录音年和发行年。假设你在平均年份 18 岁，就是你的听歌年龄。B 面取最接近这一年的歌。',
      'new-vs-old': '只看有发行年的歌：今年新歌占多少，最新与最早相差几年。',
      composers: '按署名统计作曲人。每首歌对同一人只计一次，合作曲计入每位作者。',
      'genre-map': '每首歌只取第一个具体流派，再按歌曲数归组。',
      'year-pulse': '按月份列出每月第一。缺月只代表没有数据，不代表没听歌。',
      identity: '根据年榜里常听的曲风、发行年份、专辑和艺人判断听歌偏好。',
      'share-poster': 'A 面是年度第一，B 面是最接近平均年份的歌。海报在本机绘制。',
    },
    history: '{from} 至 {to} 有 {days}的记录，最长连续 {streak}，{label} {count} 次。',
  },
  'zh-TW': {
    source: {
      'apple-music': '榜單直接取自你的 Apple Music Replay 年榜，所有計算都在瀏覽器裡完成。',
      local: '榜單依匯入紀錄中的次數排序，次數相同時看聆聽時長。排名在本機計算。',
      demo: '這是一份範例報告，用固定的模擬榜單示範排版與計算。',
    },
    chapters: {
      'color-ribbon': '每道顏色對應一首歌的封面底色，依名次排列。',
      'top-song': '年度第一就是榜單首位。名次只代表先後，不代表播放次數或時長。',
      'top-songs': '前十首各放一遍。最長曲時長除以最短曲時長，取整得出次數。',
      'artists-albums': '統計前 50 首裡屬於同一藝人或專輯的歌，再依專輯名與藝人對照專輯榜前十。',
      'release-era': '年份依序取創作年、標題裡的錄音年與發行年。假設你在平均年份 18 歲，就是你的聽歌年齡。B 面取最接近這一年的歌。',
      'new-vs-old': '只看有發行年的歌：今年新歌占多少，最新與最早相差幾年。',
      composers: '依署名統計作曲人。每首歌對同一人只計一次，合作曲計入每位作者。',
      'genre-map': '每首歌只取第一個具體曲風，再依歌曲數歸組。',
      'year-pulse': '依月份列出每月第一。缺月只代表沒有資料，不代表沒聽歌。',
      identity: '根據年榜裡常聽的曲風、發行年份、專輯和藝人判斷聽歌偏好。',
      'share-poster': 'A 面是年度第一，B 面是最接近平均年份的歌。海報在本機繪製。',
    },
    history: '{from} 至 {to} 有 {days}的紀錄，最長連續 {streak}，{label} {count} 次。',
  },
  en: {
    source: {
      'apple-music': 'Your chart comes straight from Apple Music Replay. Every number is worked out in your browser.',
      local: 'Your chart ranks tracks by the counts in your file, then by listening time. Your history stays on this device.',
      demo: 'This is a sample report. A fixed chart shows the layout and the math.',
    },
    chapters: {
      'color-ribbon': 'Each stripe is one song’s cover color, in rank order.',
      'top-song': 'Your #1 tops the chart. Rank shows order, not plays or minutes.',
      'top-songs': 'Play the top ten once each. Divide the longest track by the shortest and count whole plays.',
      'artists-albums': 'We count top 50 songs by the same artist or album, then match the top ten albums by title and artist.',
      'release-era': 'Each track takes its composition, recording or release year, in that order. Be 18 in the average year and that is your listening age. Side B is the song closest to it.',
      'new-vs-old': 'Only tracks with release years count: how many are from this year, and how far newest sits from oldest.',
      composers: 'Composers come from credits. Each person counts once per track, and co-writes credit everyone.',
      'genre-map': 'Each track keeps its first specific genre, grouped by song count.',
      'year-pulse': 'Each month shows its #1. A missing month means missing data, not silence.',
      identity: 'Your top tracks show which genres, release years, albums and artists you return to.',
      'share-poster': 'Side A is your #1. Side B is the song closest to your average year. The poster is drawn on this device.',
    },
    history: 'From {from} to {to}, you listened on {days}. Your longest streak lasted {streak}. {label} ({count}).',
  },
  ja: {
    source: {
      'apple-music': 'チャートは Apple Music Replay の年間ランキングをそのまま使います。計算はすべてブラウザ内で行います。',
      local: 'チャートは読み込んだ再生履歴から作成します。記録の回数順、同数なら再生時間順で、この端末で計算します。',
      demo: 'これはサンプルです。固定の模擬チャートでレイアウトと計算を示しています。',
    },
    chapters: {
      'color-ribbon': '色の帯は 1 曲ずつのジャケット背景色で、順位どおりに並びます。',
      'top-song': '年間 1 位はチャートの先頭曲です。順位は並び順で、再生回数や時間ではありません。',
      'top-songs': 'トップ 10 を 1 回ずつ再生。最長曲を最短曲で割り、丸ごと再生できる回数を出します。',
      'artists-albums': 'トップ 50 で同じアーティストやアルバムの曲を数え、アルバム名とアーティストでアルバムのトップ 10 と照合します。',
      'release-era': '年は作曲年、タイトル中の録音年、リリース年の順に採用します。平均の年に 18 歳だったとして、リスニング年齢を出します。B 面はその年に最も近い曲です。',
      'new-vs-old': 'リリース年のある曲だけで、今年の新曲の割合と、最新と最古の年の差を出します。',
      composers: 'クレジットから作曲者を集計します。1 曲につき同じ人は 1 回、共作は全員に数えます。',
      'genre-map': '各曲の最初の具体的なジャンルを使い、曲数でまとめます。',
      'year-pulse': '月ごとの 1 位を並べます。欠けた月はデータがないだけで、聴いていないわけではありません。',
      identity: '年間ランキングのジャンル、発売年、アルバム、アーティストから好みを読み取ります。',
      'share-poster': 'A 面は年間 1 位、B 面は平均の年に最も近い曲です。ポスターはこの端末で描画します。',
    },
    history: '{from} から {to} までの{label}は {count} です。音楽を聴いたのは {days}、最長で {streak}連続でした。',
  },
  ko: {
    source: {
      'apple-music': '차트는 Apple Music Replay 연간 차트를 그대로 씁니다. 모든 계산은 브라우저에서 합니다.',
      local: '차트는 가져온 재생 기록으로 만듭니다. 기록된 횟수가 같으면 감상 시간으로 순위를 정합니다. 순위 계산은 이 기기에서 이루어집니다.',
      demo: '샘플 리포트입니다. 고정된 모의 차트로 레이아웃과 계산을 보여 줍니다.',
    },
    chapters: {
      'color-ribbon': '색 띠 하나가 곡 하나의 커버 배경색이며, 순위대로 놓입니다.',
      'top-song': '올해의 1위는 차트 맨 위 곡입니다. 순위는 순서일 뿐, 재생 횟수나 시간이 아닙니다.',
      'top-songs': '톱 10을 한 번씩 재생합니다. 가장 긴 곡을 가장 짧은 곡으로 나눠 완곡 횟수를 냅니다.',
      'artists-albums': '톱 50에서 같은 아티스트나 앨범의 곡을 세고, 앨범명과 아티스트로 앨범 톱 10과 맞춰 봅니다.',
      'release-era': '연도는 작곡 연도, 제목 속 녹음 연도, 발매 연도 순으로 씁니다. 평균 연도에 18세였다고 보면 감상 나이가 나옵니다. B면은 그 해에 가장 가까운 곡입니다.',
      'new-vs-old': '발매 연도가 있는 곡만 봅니다. 올해 신곡 비율과 가장 새 곡과 오래된 곡의 연도 차이를 냅니다.',
      composers: '크레디트로 작곡가를 집계합니다. 한 곡에서 같은 사람은 한 번, 공동 작곡은 모두에게 셉니다.',
      'genre-map': '곡마다 첫 번째 구체적 장르를 쓰고, 곡 수로 묶습니다.',
      'year-pulse': '달마다 1위를 보여 줍니다. 빈 달은 데이터가 없다는 뜻일 뿐입니다.',
      identity: '연간 순위에 오른 곡의 장르, 발매 연도, 앨범과 아티스트를 살펴봤어요.',
      'share-poster': 'A면은 올해의 1위, B면은 평균 연도에 가장 가까운 곡입니다. 포스터는 이 기기에서 그립니다.',
    },
    history: '{from}부터 {to}까지의 기록입니다. {label} {count}회. 총 {days} 동안 들었고 최장 연속 기록은 {streak}입니다.',
  },
  fr: {
    source: {
      'apple-music': 'Votre classement vient directement d’Apple Music Replay. Tous les calculs se font dans votre navigateur.',
      local: 'Votre classement vient de votre historique importé, trié par nombre d’occurrences puis par durée. Le classement est calculé sur cet appareil.',
      demo: 'Rapport d’exemple. Un classement fictif et fixe montre la mise en page et les calculs.',
    },
    chapters: {
      'color-ribbon': 'Chaque bande reprend la couleur de pochette d’un titre, dans l’ordre du classement.',
      'top-song': 'Votre n° 1 est en tête du classement. Le rang donne l’ordre, pas les écoutes ni les minutes.',
      'top-songs': 'Le top 10 joué une fois chacun. Le plus long divisé par le plus court donne le nombre d’écoutes complètes.',
      'artists-albums': 'On compte les titres du top 50 d’un même artiste ou album, puis on compare au top 10 des albums par titre et artiste.',
      'release-era': 'Chaque titre prend son année de composition, d’enregistrement ou de sortie, dans cet ordre. Avoir 18 ans l’année moyenne donne votre âge d’écoute. La face B est le titre le plus proche de cette année.',
      'new-vs-old': 'Seuls les titres datés comptent : la part de sorties de l’année et l’écart entre le plus récent et le plus ancien.',
      composers: 'Les compositeurs viennent des crédits. Une personne compte une fois par titre, chaque coauteur est crédité.',
      'genre-map': 'Chaque titre garde son premier genre précis, regroupé par nombre de titres.',
      'year-pulse': 'Chaque mois affiche son n° 1. Un mois absent signale des données manquantes, pas du silence.',
      identity: 'Vos goûts ressortent des genres, des années de sortie, des albums et des artistes de votre classement.',
      'share-poster': 'Face A, votre n° 1. Face B, le titre le plus proche de votre année moyenne. L’affiche est dessinée sur cet appareil.',
    },
    history: 'Du {from} au {to}, votre historique indique {days} d’écoute. La plus longue série dure {streak}. {label} ({count}).',
  },
  es: {
    source: {
      'apple-music': 'Tu lista viene directamente de Apple Music Replay. Todos los cálculos se hacen en tu navegador.',
      local: 'Tu lista sale de tu historial importado, ordenado por el recuento de cada pista y luego por la duración. La lista se calcula en este dispositivo.',
      demo: 'Informe de ejemplo. Una lista simulada y fija muestra el diseño y los cálculos.',
    },
    chapters: {
      'color-ribbon': 'Cada franja es el color de portada de una canción, en orden de ranking.',
      'top-song': 'Tu n.º 1 encabeza la lista. El puesto indica el orden, no reproducciones ni minutos.',
      'top-songs': 'El top 10 sonando una vez cada uno. La más larga dividida entre la más corta da las reproducciones completas.',
      'artists-albums': 'Contamos las canciones del top 50 de un mismo artista o álbum y las cruzamos con el top 10 de álbumes por título y artista.',
      'release-era': 'Cada canción toma su año de composición, grabación o lanzamiento, en ese orden. Tener 18 años en el año medio da tu edad de escucha. La cara B es la canción más cercana a ese año.',
      'new-vs-old': 'Solo cuentan las canciones con año de lanzamiento: cuántas son de este año y cuánto separa la más nueva de la más antigua.',
      composers: 'Los compositores salen de los créditos. Cada persona cuenta una vez por canción y las coautorías suman a todos.',
      'genre-map': 'Cada canción usa su primer género concreto, agrupado por número de canciones.',
      'year-pulse': 'Cada mes muestra su n.º 1. Un mes vacío significa que faltan datos, no que no escuchaste.',
      identity: 'Tus preferencias se basan en los géneros, años de lanzamiento, álbumes y artistas de tu lista.',
      'share-poster': 'Cara A, tu n.º 1. Cara B, la canción más cercana a tu año medio. El póster se dibuja en este dispositivo.',
    },
    history: 'Del {from} al {to}, tu historial registra {days} de escucha, con una racha de {streak}. {label} ({count}).',
  },
};

export function summarizeFacts(report: ReplayReport, slide: SlideId, locale: Locale): FactsSummary {
  const copy = factsSummaryCopy[locale];
  const { tierB } = report;
  let history: string | null = null;
  if (tierB) {
    const values: Record<string, string> = {
      ...historyDates(tierB, locale),
      label: historyCountLabel(tierB, locale),
      count: formatNumber(tierB.totalPlays, locale),
    };
    const summary = copy.history.replace(/\{(\w+)\}/g, (_, key: string) => values[key]);
    const chart = tierB.chart;
    const shared = chart?.shared !== undefined && chart.officialTotal !== undefined
      ? t('tierB.shared', { shared: chart.shared, apple: chart.officialTotal, local: chart.total }, locale) : '';
    history = [summary, shared, historyNote(tierB, locale)].filter(Boolean).join(isZhLocale(locale) ? '' : ' ');
  }
  const source = copy.source[report.source];
  const { verdict } = report.portrait;
  const method = slide === 'identity' && verdict.preference === 'mixed' ? 'genre-map' : slide;
  const evidence = slide === 'identity' ? verdict.evidence : '';
  const chapter = [copy.chapters[method], evidence].filter(Boolean).join(isZhLocale(locale) ? '' : ' ');
  if (isZhLocale(locale)) {
    return { paragraphs: [chapter + source], history };
  }
  return { paragraphs: [source, chapter], history };
}
