import type { MonthStory, peakPeriod } from '../listening-insights';
import { monthName } from './listening-copy';
import type { Locale } from './messages';

type Note = MonthStory['kind'] | NonNullable<ReturnType<typeof peakPeriod>>;

export const listeningNotes = {
  zh: {
    close: '差一点 {month}就追上了。',
    streak: '这段时间你的耳机是怎么充电的？',
    song: '听到这首还能想起那个月吗？',
    late: '说好听完这首就睡的。',
    wake: '你喜欢关掉闹钟就开始放歌吗？',
    morning: '戴上耳机就算开工了。',
    lunch: '先挑好歌再想吃什么。',
    afternoon: '听完这首还需要喝咖啡吗？',
    commute: '再走一站就能听完这首了。',
    evening: '洗澡前挑歌也算洗澡时间吗？',
  },
  'zh-TW': {
    close: '差一點 {month}就追上了。',
    streak: '這段時間你的耳機是怎麼充電的？',
    song: '聽到這首還能想起那個月嗎？',
    late: '說好聽完這首就睡的。',
    wake: '你喜歡關掉鬧鐘就開始放歌嗎？',
    morning: '戴上耳機就算開工了。',
    lunch: '先挑好歌再想吃什麼。',
    afternoon: '聽完這首還需要喝咖啡嗎？',
    commute: '再走一站就能聽完這首了。',
    evening: '洗澡前挑歌也算洗澡時間嗎？',
  },
  en: {
    close: '{month} nearly caught up.',
    streak: 'When did you find time to charge your headphones?',
    song: 'Does this song take you back to that month?',
    late: 'Just one more song before bed. Promise.',
    wake: 'Do you hit play as soon as the alarm goes off?',
    morning: 'Headphones on. That counts as clocking in.',
    lunch: 'Pick a song first. Figure out lunch later.',
    afternoon: 'Can this one save you a coffee?',
    commute: 'One more stop and you can finish the song.',
    evening: 'Does picking the music count as shower time?',
  },
  ja: {
    close: '{month}もあと少しで追いつくところでした。',
    streak: 'イヤホンを充電する暇はありましたか？',
    song: 'この曲を聴くとあの月を思い出しますか？',
    late: 'この曲が終わったら寝るはずだったのに。',
    wake: '目覚ましを止めたらすぐに再生？',
    morning: 'イヤホンをつけたら仕事開始。',
    lunch: '何を食べるかより先に曲を決めよう。',
    afternoon: 'この曲でコーヒーを一杯節約できそう？',
    commute: 'あと一駅歩けば最後まで聴けそう。',
    evening: '曲を選ぶ時間もお風呂の時間に入る？',
  },
  ko: {
    close: '{month}이 바짝 따라왔어요.',
    streak: '이어폰은 대체 언제 충전했어요?',
    song: '이 노래를 들으면 그달이 떠오르나요?',
    late: '딱 한 곡만 더 듣고 자려고 했는데.',
    wake: '알람을 끄자마자 음악부터 트나요?',
    morning: '이어폰을 끼면 일단 출근 완료.',
    lunch: '노래부터 고르고 점심 메뉴는 그다음에.',
    afternoon: '이 곡이면 커피 한 잔 아낄 수 있을까요?',
    commute: '한 정거장만 더 걸으면 끝까지 듣겠네요.',
    evening: '샤워할 때 들을 노래 고르는 시간도 샤워 시간인가요?',
  },
  fr: {
    close: 'Il s’en est fallu de peu pour {month}.',
    streak: 'Vous avez trouvé le temps de recharger vos écouteurs ?',
    song: 'Ce morceau vous rappelle ce mois-là ?',
    late: 'C’était censé être le dernier morceau avant de dormir.',
    wake: 'À peine le réveil coupé et déjà en musique ?',
    morning: 'Mettre son casque compte comme pointer au bureau.',
    lunch: 'On choisit le morceau avant le menu.',
    afternoon: 'Ce morceau peut remplacer un café ?',
    commute: 'Encore une station pour écouter la fin.',
    evening: 'Choisir la musique fait partie du temps de douche ?',
  },
  es: {
    close: 'El mes de {month} casi lo alcanza.',
    streak: '¿Cuándo te dio tiempo a cargar los auriculares?',
    song: '¿Esta canción te lleva de vuelta a ese mes?',
    late: 'Solo una canción más y a dormir. Lo prometo.',
    wake: '¿Apagas la alarma y le das al play?',
    morning: 'Ponerse los auriculares ya cuenta como fichar.',
    lunch: 'Primero la canción. Luego el menú.',
    afternoon: '¿Con esta canción te ahorras un café?',
    commute: 'Una parada más y terminas la canción.',
    evening: '¿Elegir la música también cuenta como tiempo de ducha?',
  },
} satisfies Record<Locale, Record<Note, string>>;

export function monthNote(story: MonthStory, locale: Locale) {
  const note = listeningNotes[locale][story.kind];
  return story.kind === 'close' ? note.replace('{month}', monthName(story.runner, locale)) : note;
}
