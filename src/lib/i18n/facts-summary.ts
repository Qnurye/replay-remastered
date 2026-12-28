import { durationPair } from '../report-tracks';
import { annualMinutes } from '../listening-insights';
import { historyCountLabel, historyDates, historyNote } from '../history-summary';
import { formatNumber, isZhLocale, t } from './index';
import type { Locale } from './messages';
import type { ReplayReport, SlideId } from '../types';

interface FactsSummaryCopy {
  source: Record<ReplayReport['source'], string>;
  chapters: Record<SlideId, string>;
  library: Record<'composers' | 'genre-map', (year: number, total: string, known: string) => string>;
  importedPair: (longest: number, shortest: number) => string;
  chartPoster: string;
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
      'color-ribbon': '色带取自上榜专辑的封面。相邻的近似色会合并。',
      'top-song': '年度第一就是榜单首位。名次只代表先后，不代表播放次数或时长。',
      'top-songs': '前十首各放一遍。最长曲时长除以最短曲时长，取整得出次数。',
      'artists-albums': '统计前 50 首里属于同一艺人或专辑的歌，再按专辑名和艺人对照专辑榜前十。',
      'release-era': '年份依次取创作年、标题里的录音年和发行年。假设你在平均年份 18 岁，就是你的听歌年龄。B 面取最接近这一年的歌。',
      'new-vs-old': '只看有发行年的歌：今年新歌占多少，最新与最早相差几年。',
      composers: '按署名统计作曲人。每首歌对同一人只计一次，合作曲计入每位作者。',
      'genre-map': '每首歌只取第一个具体流派，再按歌曲数归组。',
      'genre-seasons': '每个月里，各流派占你收听时长的比例。',
      'year-pulse': '每月听得最多的艺人、单曲和专辑。',
      'listening-clock': '一年的收听时长，按当地时间分到一天中的每个小时。',
      identity: '根据年榜里常听的曲风、发行年份、专辑和艺人判断听歌偏好。',
      'share-poster': '全年时长取自播放记录。收听高峰按累计时长计算。海报在本机绘制。',
    },
    library: {
      composers: (year, total, known) => `截至 ${year} 年，记录里共有 ${total} 首不同的歌，其中 ${known} 首有作曲署名。同一首歌在每位作曲人名下只算一次。`,
      'genre-map': (year, total, known) => `截至 ${year} 年，记录里共有 ${total} 首不同的歌，其中 ${known} 首标明了流派。每首歌只取第一个具体流派，没标明流派的也计入总数。`,
    },
    importedPair: (longest, shortest) => `导入的歌曲里，第 ${longest} 名最长，第 ${shortest} 名最短。`,
    chartPoster: '年榜里重复出现的艺人和专辑只计一次。海报在本机绘制。',
    history: '{from} 至 {to} 有 {days}的记录，最长连续 {streak}，{label} {count} 次。',
  },
  'zh-TW': {
    source: {
      'apple-music': '榜單直接取自你的 Apple Music Replay 年榜，所有計算都在瀏覽器裡完成。',
      local: '榜單依匯入紀錄中的次數排序，次數相同時看聆聽時長。排名在本機計算。',
      demo: '這是一份範例報告，用固定的模擬榜單示範排版與計算。',
    },
    chapters: {
      'color-ribbon': '色帶取自上榜專輯的封面。相鄰的近似色會合併。',
      'top-song': '年度第一就是榜單首位。名次只代表先後，不代表播放次數或時長。',
      'top-songs': '前十首各放一遍。最長曲時長除以最短曲時長，取整得出次數。',
      'artists-albums': '統計前 50 首裡屬於同一藝人或專輯的歌，再依專輯名與藝人對照專輯榜前十。',
      'release-era': '年份依序取創作年、標題裡的錄音年與發行年。假設你在平均年份 18 歲，就是你的聽歌年齡。B 面取最接近這一年的歌。',
      'new-vs-old': '只看有發行年的歌：今年新歌占多少，最新與最早相差幾年。',
      composers: '依署名統計作曲人。每首歌對同一人只計一次，合作曲計入每位作者。',
      'genre-map': '每首歌只取第一個具體曲風，再依歌曲數歸組。',
      'genre-seasons': '每個月裡，各曲風占你聆聽時長的比例。',
      'year-pulse': '每月最常聽的藝人、單曲和專輯。',
      'listening-clock': '一年的聆聽時長，依當地時間分到一天中的每個小時。',
      identity: '根據年榜裡常聽的曲風、發行年份、專輯和藝人判斷聽歌偏好。',
      'share-poster': '全年時長取自播放記錄。聆聽高峰按累計時長計算。海報在本機繪製。',
    },
    library: {
      composers: (year, total, known) => `截至 ${year} 年，紀錄裡共有 ${total} 首不同的歌，其中 ${known} 首有作曲署名。同一首歌在每位作曲人名下只算一次。`,
      'genre-map': (year, total, known) => `截至 ${year} 年，紀錄裡共有 ${total} 首不同的歌，其中 ${known} 首標明了曲風。每首歌只取第一個具體曲風，沒標明曲風的也計入總數。`,
    },
    importedPair: (longest, shortest) => `匯入的歌曲裡，第 ${longest} 名最長，第 ${shortest} 名最短。`,
    chartPoster: '年榜裡重複出現的藝人和專輯只計一次。海報在本機繪製。',
    history: '{from} 至 {to} 有 {days}的紀錄，最長連續 {streak}，{label} {count} 次。',
  },
  en: {
    source: {
      'apple-music': 'Your chart comes straight from Apple Music Replay. Every number is worked out in your browser.',
      local: 'Your chart ranks tracks by the counts in your file, then by listening time. Your history stays on this device.',
      demo: 'This is a sample report. A fixed chart shows the layout and the math.',
    },
    chapters: {
      'color-ribbon': 'The ribbon uses album cover colors from your chart. Similar colors next to each other merge into one band.',
      'top-song': 'Your #1 tops the chart. Rank shows order, not plays or minutes.',
      'top-songs': 'Play the top ten once each. Divide the longest track by the shortest and count whole plays.',
      'artists-albums': 'We count top 50 songs by the same artist or album, then match the top ten albums by title and artist.',
      'release-era': 'Each track takes its composition, recording or release year, in that order. Be 18 in the average year and that is your listening age. Side B is the song closest to it.',
      'new-vs-old': 'Only tracks with release years count: how many are from this year, and how far newest sits from oldest.',
      composers: 'Composers come from credits. Each person counts once per track, and co-writes credit everyone.',
      'genre-map': 'Each track keeps its first specific genre, grouped by song count.',
      'genre-seasons': 'How your listening time split across genres, month by month.',
      'year-pulse': 'Your top artist, song and album each month.',
      'listening-clock': 'A year of listening, spread across the hours of the day in your local time.',
      identity: 'Your top tracks show which genres, release years, albums and artists you return to.',
      'share-poster': 'Your listening history gives the total minutes. The month and hour with the most listening time are your peaks. The poster is drawn on this device.',
    },
    library: {
      composers: (year, total, known) => `Through ${year}, composer credits are available for ${known} of ${total} tracks in your listening history. Each track counts once per credited composer.`,
      'genre-map': (year, total, known) => `Through ${year}, ${known} of ${total} tracks in your listening history have a genre. Only the first specific genre counts. Percentages include tracks with no genre.`,
    },
    importedPair: (longest, shortest) => `Of the tracks you imported, #${longest} is the longest and #${shortest} is the shortest.`,
    chartPoster: 'Each artist and album on your chart counts once. The poster is drawn on this device.',
    history: 'From {from} to {to}, you listened on {days}. Your longest streak lasted {streak}. {label} ({count}).',
  },
  ja: {
    source: {
      'apple-music': 'チャートは Apple Music Replay の年間ランキングをそのまま使います。計算はすべてブラウザ内で行います。',
      local: 'チャートは読み込んだ再生履歴から作成します。記録の回数順、同数なら再生時間順で、この端末で計算します。',
      demo: 'これはサンプルです。固定の模擬チャートでレイアウトと計算を示しています。',
    },
    chapters: {
      'color-ribbon': 'チャートに入ったアルバムのジャケットから色を選び、隣り合う似た色をひとつにまとめています。',
      'top-song': '年間 1 位はチャートの先頭曲です。順位は並び順で、再生回数や時間ではありません。',
      'top-songs': 'トップ 10 を 1 回ずつ再生。最長曲を最短曲で割り、丸ごと再生できる回数を出します。',
      'artists-albums': 'トップ 50 で同じアーティストやアルバムの曲を数え、アルバム名とアーティストでアルバムのトップ 10 と照合します。',
      'release-era': '年は作曲年、タイトル中の録音年、リリース年の順に採用します。平均の年に 18 歳だったとして、リスニング年齢を出します。B 面はその年に最も近い曲です。',
      'new-vs-old': 'リリース年のある曲だけで、今年の新曲の割合と、最新と最古の年の差を出します。',
      composers: 'クレジットから作曲者を集計します。1 曲につき同じ人は 1 回、共作は全員に数えます。',
      'genre-map': '各曲の最初の具体的なジャンルを使い、曲数でまとめます。',
      'genre-seasons': '月ごとに、再生時間がどのジャンルに分かれたかを示します。',
      'year-pulse': '各月で最もよく聴いたアーティスト、曲、アルバム。',
      'listening-clock': '一年分の再生時間を、現地時刻で一日の各時間に振り分けています。',
      identity: '年間ランキングのジャンル、発売年、アルバム、アーティストから好みを読み取ります。',
      'share-poster': '年間の再生時間は再生履歴の合計です。最も長く聴いた月と時間帯を集計します。ポスターはこの端末で作成します。',
    },
    library: {
      composers: (year, total, known) => `${year}年までに聴いた全${total}曲のうち、作曲者がわかるのは${known}曲です。共作でも、作曲者ごとに1曲として数えます。`,
      'genre-map': (year, total, known) => `${year}年までに聴いた全${total}曲のうち、ジャンルがわかるのは${known}曲です。最初の具体的なジャンルを使い、ジャンル不明の曲も全体に含めて割合を出します。`,
    },
    importedPair: (longest, shortest) => `読み込んだ曲のうち、最も長いのは${longest}位、最も短いのは${shortest}位の曲です。`,
    chartPoster: '年間チャートで同じアーティストやアルバムは一度だけ数えます。ポスターはこの端末で作成します。',
    history: '{from} から {to} までの{label}は {count} です。音楽を聴いたのは {days}、最長で {streak}連続でした。',
  },
  ko: {
    source: {
      'apple-music': '차트는 Apple Music Replay 연간 차트를 그대로 씁니다. 모든 계산은 브라우저에서 합니다.',
      local: '차트는 가져온 재생 기록으로 만듭니다. 기록된 횟수가 같으면 감상 시간으로 순위를 정합니다. 순위 계산은 이 기기에서 이루어집니다.',
      demo: '샘플 리포트입니다. 고정된 모의 차트로 레이아웃과 계산을 보여 줍니다.',
    },
    chapters: {
      'color-ribbon': '차트에 오른 앨범 표지에서 색을 골라 서로 이웃한 비슷한 색을 하나로 합쳤어요.',
      'top-song': '올해의 1위는 차트 맨 위 곡입니다. 순위는 순서일 뿐, 재생 횟수나 시간이 아닙니다.',
      'top-songs': '톱 10을 한 번씩 재생합니다. 가장 긴 곡을 가장 짧은 곡으로 나눠 완곡 횟수를 냅니다.',
      'artists-albums': '톱 50에서 같은 아티스트나 앨범의 곡을 세고, 앨범명과 아티스트로 앨범 톱 10과 맞춰 봅니다.',
      'release-era': '연도는 작곡 연도, 제목 속 녹음 연도, 발매 연도 순으로 씁니다. 평균 연도에 18세였다고 보면 감상 나이가 나옵니다. B면은 그 해에 가장 가까운 곡입니다.',
      'new-vs-old': '발매 연도가 있는 곡만 봅니다. 올해 신곡 비율과 가장 새 곡과 오래된 곡의 연도 차이를 냅니다.',
      composers: '크레디트로 작곡가를 집계합니다. 한 곡에서 같은 사람은 한 번, 공동 작곡은 모두에게 셉니다.',
      'genre-map': '곡마다 첫 번째 구체적 장르를 쓰고, 곡 수로 묶습니다.',
      'genre-seasons': '달마다 들은 시간이 장르별로 어떻게 나뉘었는지 보여 줍니다.',
      'year-pulse': '매달 가장 많이 들은 아티스트, 곡, 앨범이에요.',
      'listening-clock': '1년 동안 들은 시간을 현지 시각 기준으로 하루의 시간대에 나눴습니다.',
      identity: '연간 순위에 오른 곡의 장르, 발매 연도, 앨범과 아티스트를 살펴봤어요.',
      'share-poster': '재생 기록에서 총 감상 시간을 더하고 가장 오래 들은 달과 시간대를 찾아요. 포스터는 이 기기에서 만들어요.',
    },
    library: {
      composers: (year, total, known) => `${year}년까지 들은 ${total}곡 중 ${known}곡에 작곡가 정보가 있어요. 공동 작곡한 곡은 작곡가마다 한 번씩 세요.`,
      'genre-map': (year, total, known) => `${year}년까지 들은 ${total}곡 중 ${known}곡에 장르 정보가 있어요. 처음 표시된 구체적인 장르만 쓰고, 장르를 모르는 곡도 전체 곡 수에 포함해요.`,
    },
    importedPair: (longest, shortest) => `가져온 곡 중 ${longest}위 곡이 가장 길고 ${shortest}위 곡이 가장 짧아요.`,
    chartPoster: '연간 차트에 여러 번 나온 아티스트와 앨범은 한 번만 세요. 포스터는 이 기기에서 만들어요.',
    history: '{from}부터 {to}까지의 기록입니다. {label} {count}회. 총 {days} 동안 들었고 최장 연속 기록은 {streak}입니다.',
  },
  fr: {
    source: {
      'apple-music': 'Votre classement vient directement d’Apple Music Replay. Tous les calculs se font dans votre navigateur.',
      local: 'Votre classement vient de votre historique importé, trié par nombre d’occurrences puis par durée. Le classement est calculé sur cet appareil.',
      demo: 'Rapport d’exemple. Un classement fictif et fixe montre la mise en page et les calculs.',
    },
    chapters: {
      'color-ribbon': 'Les couleurs du ruban viennent des pochettes de votre classement. Les teintes voisines proches sont regroupées.',
      'top-song': 'Votre n° 1 est en tête du classement. Le rang donne l’ordre, pas les écoutes ni les minutes.',
      'top-songs': 'Le top 10 joué une fois chacun. Le plus long divisé par le plus court donne le nombre d’écoutes complètes.',
      'artists-albums': 'On compte les titres du top 50 d’un même artiste ou album, puis on compare au top 10 des albums par titre et artiste.',
      'release-era': 'Chaque titre prend son année de composition, d’enregistrement ou de sortie, dans cet ordre. Avoir 18 ans l’année moyenne donne votre âge d’écoute. La face B est le titre le plus proche de cette année.',
      'new-vs-old': 'Seuls les titres datés comptent : la part de sorties de l’année et l’écart entre le plus récent et le plus ancien.',
      composers: 'Les compositeurs viennent des crédits. Une personne compte une fois par titre, chaque coauteur est crédité.',
      'genre-map': 'Chaque titre garde son premier genre précis, regroupé par nombre de titres.',
      'genre-seasons': 'La part de chaque genre dans votre temps d’écoute, mois par mois.',
      'year-pulse': 'Votre artiste, votre titre et votre album les plus écoutés chaque mois.',
      'listening-clock': 'Une année d’écoute répartie sur les heures de la journée, à l’heure locale.',
      identity: 'Vos goûts ressortent des genres, des années de sortie, des albums et des artistes de votre classement.',
      'share-poster': 'Le total provient de votre historique d’écoute. Les pics correspondent au mois et à l’heure où vous avez écouté le plus longtemps. L’affiche est créée sur cet appareil.',
    },
    library: {
      composers: (year, total, known) => `Dans votre historique jusqu’en ${year} inclus, les crédits de composition sont disponibles pour ${known} titres sur ${total}. Chaque titre compte une fois par compositeur.`,
      'genre-map': (year, total, known) => `Dans votre historique jusqu’en ${year} inclus, le genre est connu pour ${known} titres sur ${total}. Seul le premier genre précis est retenu. Les pourcentages incluent les titres sans genre.`,
    },
    importedPair: (longest, shortest) => `Parmi les morceaux importés, le plus long est classé ${longest} et le plus court ${shortest}.`,
    chartPoster: 'Chaque artiste et chaque album du classement ne comptent qu’une fois. L’affiche est créée sur cet appareil.',
    history: 'Du {from} au {to}, votre historique indique {days} d’écoute. La plus longue série dure {streak}. {label} ({count}).',
  },
  es: {
    source: {
      'apple-music': 'Tu lista viene directamente de Apple Music Replay. Todos los cálculos se hacen en tu navegador.',
      local: 'Tu lista sale de tu historial importado, ordenado por el recuento de cada pista y luego por la duración. La lista se calcula en este dispositivo.',
      demo: 'Informe de ejemplo. Una lista simulada y fija muestra el diseño y los cálculos.',
    },
    chapters: {
      'color-ribbon': 'La cinta toma sus colores de las portadas de tu lista. Los tonos parecidos que quedan juntos forman una sola franja.',
      'top-song': 'Tu n.º 1 encabeza la lista. El puesto indica el orden, no reproducciones ni minutos.',
      'top-songs': 'El top 10 sonando una vez cada uno. La más larga dividida entre la más corta da las reproducciones completas.',
      'artists-albums': 'Contamos las canciones del top 50 de un mismo artista o álbum y las cruzamos con el top 10 de álbumes por título y artista.',
      'release-era': 'Cada canción toma su año de composición, grabación o lanzamiento, en ese orden. Tener 18 años en el año medio da tu edad de escucha. La cara B es la canción más cercana a ese año.',
      'new-vs-old': 'Solo cuentan las canciones con año de lanzamiento: cuántas son de este año y cuánto separa la más nueva de la más antigua.',
      composers: 'Los compositores salen de los créditos. Cada persona cuenta una vez por canción y las coautorías suman a todos.',
      'genre-map': 'Cada canción usa su primer género concreto, agrupado por número de canciones.',
      'genre-seasons': 'Cómo se repartió tu tiempo de escucha entre géneros, mes a mes.',
      'year-pulse': 'Tu artista, canción y álbum más escuchados de cada mes.',
      'listening-clock': 'Un año de escucha repartido por las horas del día, en tu hora local.',
      identity: 'Tus preferencias se basan en los géneros, años de lanzamiento, álbumes y artistas de tu lista.',
      'share-poster': 'El total de minutos sale de tu historial. Los máximos indican el mes y la hora en que más tiempo escuchaste música. El póster se crea en este dispositivo.',
    },
    library: {
      composers: (year, total, known) => `De los ${total} temas que escuchaste hasta ${year} inclusive, ${known} tienen créditos de composición. Cada tema cuenta una vez por compositor.`,
      'genre-map': (year, total, known) => `De los ${total} temas que escuchaste hasta ${year} inclusive, ${known} tienen género. Solo se usa el primer género específico. Los porcentajes incluyen los temas sin género.`,
    },
    importedPair: (longest, shortest) => `De las canciones importadas, la más larga ocupa el puesto ${longest} y la más corta el ${shortest}.`,
    chartPoster: 'Cada artista y cada álbum de tu lista anual cuentan una sola vez. El póster se crea en este dispositivo.',
    history: 'Del {from} al {to}, tu historial registra {days} de escucha, con una racha de {streak}. {label} ({count}).',
  },
};

export function summarizeFacts(report: ReplayReport, slide: SlideId, locale: Locale): FactsSummary {
  const copy = factsSummaryCopy[locale];
  if (slide === 'genre-seasons' || slide === 'listening-clock' || slide === 'year-pulse') {
    return { paragraphs: [copy.chapters[slide]], history: null };
  }
  const { tierB } = report;
  if ((tierB || report.source === 'local') && (slide === 'composers' || slide === 'genre-map')) {
    const { tracks, territories } = report.library;
    const known = slide === 'composers' ? report.composers.coveredCount : tracks.length - territories.unknown.length;
    const scope = copy.library[slide](report.year, formatNumber(tracks.length, locale), formatNumber(known, locale));
    return { paragraphs: [scope], history: null };
  }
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
  const pair = slide === 'top-songs' && tierB?.chart?.durationComparison ? durationPair(report) : null;
  if ((slide === 'top-song' && report.topSong.rank !== 1)
    || (slide === 'top-songs' && !pair && report.portrait.mix.totalSeconds === null)) {
    return { paragraphs: [source], history };
  }
  const { verdict } = report.portrait;
  const method = slide === 'identity' && verdict.preference === 'mixed' ? 'genre-map' : slide;
  const evidence = slide === 'identity' ? verdict.evidence : '';
  const explanation = pair ? copy.importedPair(pair.longest.rank, pair.shortest.rank)
    : slide === 'share-poster' && !annualMinutes(report) ? copy.chartPoster : copy.chapters[method];
  const chapter = [explanation, evidence].filter(Boolean).join(isZhLocale(locale) ? '' : ' ');
  if (isZhLocale(locale)) {
    return { paragraphs: [chapter + source], history };
  }
  return { paragraphs: [source, chapter], history };
}
