import { REPORT_YEAR } from '../lib/season';
import { pagePath, pages, type Language } from './pages';

const labels = {
  zh: {
    sample: '用示例试算', clear: '清空', minutes: '听歌分钟数', days: '统计天数', years: '歌曲发行年份',
    hint: '用空格、逗号或换行分隔。同年发行的歌，每首填一次。',
    offline: '启用 JavaScript 即可计算，也可以参考下方算例。',
    privacy: '无需登录。输入只在当前页面计算，不会上传。',
  },
  'zh-TW': {
    sample: '用範例試算', clear: '清除', minutes: '聆聽分鐘數', days: '統計天數', years: '歌曲發行年份',
    hint: '用空格、逗號或換行分隔。同一年發行的歌，每首填一次。',
    offline: '啟用 JavaScript 即可計算，也可以參考下方範例。',
    privacy: '不必登入。輸入的數字只在這個頁面計算，不會上傳。',
  },
  en: {
    sample: 'Try an example', clear: 'Clear', minutes: 'Minutes listened', days: 'Days in the period', years: 'Song release years',
    hint: 'Separate years with spaces, commas, or line breaks. Repeat a year for each song released that year.',
    offline: 'Enable JavaScript to calculate, or follow the example below.',
    privacy: 'No sign-in. Your numbers stay on this page.',
  },
};

function calculator(language: Language, fields: string) {
  const copy = labels[language];
  return `
    <section class="calculator">
      <div class="fields" data-year="${REPORT_YEAR}" hidden>
        ${fields}
        <button type="button" id="sample">${copy.sample}</button>
        <button type="button" id="clear">${copy.clear}</button>
      </div>
      <output aria-live="polite" aria-atomic="true"></output>
      <noscript>${copy.offline}</noscript>
    </section>
    <p class="privacy">${copy.privacy}</p>`;
}

export function timeTool(language: Language) {
  const copy = labels[language];
  const form = calculator(language, `
    <label for="minutes">${copy.minutes}</label>
    <input id="minutes" type="text" inputmode="numeric" autocomplete="off" placeholder="37,895">
    <label for="days">${copy.days}</label>
    <input id="days" type="text" inputmode="numeric" autocomplete="off" value="365">`);
  const guide = pagePath('replay', language);
  const intro = `<p class="lead">${pages.time[language].summary}</p>${form}`;
  if (language === 'zh-TW') return intro + `
    <h2>37,895 分鐘是多久？</h2>
    <p>這是<a href="/?demo=crate">範例報告</a>裡的聆聽時間。每 60 分鐘算一小時，一共是 631 小時 35 分鐘。再按 24 小時算一天，就是 26 天 7 小時 35 分鐘。分攤到 365 天，每天平均聽約 103.8 分鐘。</p>
    <h2>該填幾天？</h2>
    <p>先確認<a href="${guide}">音樂回憶</a>顯示的是月榜還是年榜。想知道 9 月每天平均聽多久就填 30。計算 ${REPORT_YEAR} 全年填 365，閏年填 366。也可以只填有聽歌的天數，算出這些日子的平均聆聽時間。</p>
    <p>Apple 年榜沒有提供確切的截止日期。以全年天數換算，會把總分鐘數平均分配到一整年。想知道自己在哪幾天聽過歌，可以<a href="${pagePath('history', language)}">匯入播放紀錄</a>。</p>`;
  return intro + (language === 'zh' ? `
    <h2>37,895 分钟是多久？</h2>
    <p>这是<a href="/?demo=crate">示例报告</a>里的听歌时长。每 60 分钟算一小时，一共是 631 小时 35 分钟。再按 24 小时算一天，就是 26 天 7 小时 35 分钟。平摊到 365 天，每天约听 103.8 分钟。</p>
    <h2>该填多少天？</h2>
    <p>看<a href="${guide}">音乐回忆</a>时，先分清月榜和年榜。比如想算 9 月的日均时长就填 30。按 ${REPORT_YEAR} 全年算填 365，闰年填 366。也能填实际听歌天数，算出有听歌的日子平均听了多久。</p>
    <p>Apple 年榜没有提供精确截止日。按全年换算得到的是全年日均值。如果你想知道自己在哪些天听过歌，可以<a href="${pagePath('history', language)}">导入播放历史</a>。</p>` : `
    <h2>How long is 37,895 minutes?</h2>
    <p>That’s the listening time in our <a href="/?demo=crate">sample report</a>. Divide by 60 to get 631 hours and 35 minutes. At 24 hours per day, that’s 26 days, 7 hours, and 35 minutes. Across 365 days, the average is about 103.8 minutes a day.</p>
    <h2>How many days should I enter?</h2>
    <p>Check the period on your <a href="${guide}">Replay chart</a>. Use 30 for September, 365 for all of ${REPORT_YEAR}, or 366 for a leap year. For an average on days you played music, enter only those days.</p>
    <p>Apple’s annual chart doesn’t specify an exact cutoff. Dividing by the length of the year spreads the total over that whole year. You can <a href="${pagePath('history', language)}">import your listening history</a> to count the days you listened.</p>`);
}

export function ageTool(language: Language) {
  const copy = labels[language];
  const form = calculator(language, `
    <label for="years">${copy.years}</label>
    <textarea id="years" rows="3" spellcheck="false" autocomplete="off" aria-describedby="hint" placeholder="1998, 2004, 2010, 2016, 2022"></textarea>
    <p id="hint">${copy.hint}</p>`);
  const poster = pagePath('poster', language);
  const intro = `<p class="lead">${pages.age[language].summary}</p>${form}`;
  if (language === 'zh-TW') return intro + `
    <h2>音樂年齡怎麼算？</h2>
    <p>假設你在這些歌的平均發行年份滿 18 歲，到了 ${REPORT_YEAR} 年會是幾歲？五首歌分別在 1998、2004、2010、2016 和 2022 年發行，平均是 2010 年。算下來就是 ${REPORT_YEAR} − 2010 + 18 = ${REPORT_YEAR - 2010 + 18} 歲。</p>
    <p>每首歌只算一次，播放次數不影響結果。平均年份四捨五入，以發行年份試算時最高顯示 95 歲。這個數字描述的是你常聽的音樂年代，與你的實際年齡無關。</p>
    <h2>為什麼完整報告的結果可能不同？</h2>
    <p>完整報告優先採用能確認的作曲年代，其次是錄音年份，最後才看發行年份。古典作品因此可能算出超過 95 歲。至少要有 5 首歌的年份，而且要涵蓋榜單的 60%。可以在「計算方式」查看實際採用的年份。</p>
    <p>平均年份也會影響<a href="${poster}">雙面唱片海報</a>的背面放哪首歌。</p>`;
  return intro + (language === 'zh' ? `
    <h2>音乐年龄怎么算？</h2>
    <p>假设你在这些歌的平均发行年份满 18 岁，到 ${REPORT_YEAR} 年会是几岁？例如五首歌分别发行于 1998、2004、2010、2016 和 2022 年，平均是 2010 年。算下来就是 ${REPORT_YEAR} − 2010 + 18 = ${REPORT_YEAR - 2010 + 18} 岁。</p>
    <p>每首歌占一票，不按播放次数加权。平均年份四舍五入，按发行年份试算时最高显示 95 岁。这是 Remastered 对歌单年代的描述，和你的真实年龄无关。</p>
    <h2>为什么完整报告的结果会变？</h2>
    <p>完整报告优先使用能确认的作曲年代、录音年份，再看发行年份。古典作品因此可能算出超过 95 岁。至少要有 5 首歌的年份，而且要覆盖榜单的 60%。在「怎么算的」里可以核对实际取值。</p>
    <p>这个平均年份还会决定<a href="${poster}">双面海报</a>的背面放哪首歌。</p>` : `
    <h2>How is listening age calculated?</h2>
    <p>Imagine turning 18 in the average release year of these songs. How old would you be in ${REPORT_YEAR}? Five songs released in 1998, 2004, 2010, 2016, and 2022 average out to 2010. That gives ${REPORT_YEAR} − 2010 + 18 = ${REPORT_YEAR - 2010 + 18} years.</p>
    <p>Each song counts once, regardless of plays. We round the average to the nearest year and cap this release-year estimate at 95. This is a Remastered measure of your playlist’s era. It says nothing about your actual age.</p>
    <h2>Why might my full report differ?</h2>
    <p>The full report prefers a known composition date, then a recording date, then a release date. Classical works can push the result above 95. At least five songs and 60% of the chart need dates. The report shows which dates it used.</p>
    <p>The average year also helps pick the B-side of your <a href="${poster}">two-sided poster</a>.</p>`);
}
