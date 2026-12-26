import { REPORT_YEAR } from '../lib/season';
import { pagePath, pages, type Language } from './pages';

const labels = {
  zh: {
    sample: '用示例试算', clear: '清空', minutes: '听歌分钟数', days: '统计天数', years: '歌曲发行年份',
    hint: '用空格、逗号或换行分隔。两首歌同年发行，就填两次。',
    offline: '计算器需要 JavaScript。下方有完整算例。',
    privacy: '不用登录，输入的数字不会上传。',
  },
  'zh-TW': {
    sample: '用範例試算', clear: '清除', minutes: '聆聽分鐘數', days: '統計天數', years: '歌曲發行年份',
    hint: '用空格、逗號或換行分隔。兩首歌同年發行，就填兩次。',
    offline: '計算機需要 JavaScript。下方有完整範例。',
    privacy: '不用登入，輸入的數字不會上傳。',
  },
  en: {
    sample: 'Try an example', clear: 'Clear', minutes: 'Minutes listened', days: 'Days in the period', years: 'Song release years',
    hint: 'Separate years with spaces, commas, or line breaks. If two songs came out the same year, enter it twice.',
    offline: 'Enable JavaScript to calculate, or follow the example below.',
    privacy: 'Your numbers stay in your browser. You do not need an account.',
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
    <h2>37,895 分鐘有多長？</h2>
    <p><a href="/?demo=crate">範例報告</a>裡的 37,895 分鐘相當於 26&nbsp;天 7&nbsp;小時 35&nbsp;分鐘。分攤到 ${REPORT_YEAR} 年的 365 天，每天平均聽 103.8 分鐘。假設只有 300 天聽過歌，那些日子每天平均聽了 126.3 分鐘。</p>
    <h2>統計天數怎麼填？</h2>
    <p>用<a href="${guide}">音樂回憶</a>的月榜，就填當月天數。算 9 月填 30，算全年填 365，閏年填 366。</p>
    <p>Apple 沒有列出年榜的確切截止日。要查哪些日子有聽歌，可以<a href="${pagePath('history', language)}">匯入播放紀錄</a>。</p>`;
  return intro + (language === 'zh' ? `
    <h2>37,895 分钟有多久？</h2>
    <p><a href="/?demo=crate">示例报告</a>里的 37,895 分钟相当于 26&nbsp;天 7&nbsp;小时 35&nbsp;分钟。平摊到 ${REPORT_YEAR} 年的 365 天，平均每天听 103.8 分钟。如果只在其中 300 天听过歌，那些天平均听了 126.3 分钟。</p>
    <h2>统计天数怎么填？</h2>
    <p>用<a href="${guide}">音乐回忆</a>的月榜，就填当月天数。算 9 月填 30，算全年填 365，闰年填 366。</p>
    <p>Apple 没有列出年榜的确切截止日。要查哪些天听过歌，可以<a href="${pagePath('history', language)}">导入播放历史</a>。</p>` : `
    <h2>How long is 37,895 minutes?</h2>
    <p>The 37,895 minutes in the <a href="/?demo=crate">sample report</a> add up to 26 days, 7 hours, and 35 minutes. Over the 365 days of ${REPORT_YEAR}, that averages 103.8 minutes per day. If you listened on 300 of those days, the average for those days is 126.3 minutes.</p>
    <h2>How many days should I enter?</h2>
    <p>For a monthly <a href="${guide}">Replay chart</a>, use the number of days in that month. Enter 30 for September, 365 for a full year, or 366 for a leap year.</p>
    <p>Apple does not give an exact cutoff date for the annual chart. To count the days you played music, <a href="${pagePath('history', language)}">import your listening history</a>.</p>`);
}

export function ageTool(language: Language) {
  const copy = labels[language];
  const form = calculator(language, `
    <label for="years">${copy.years}</label>
    <textarea id="years" rows="3" spellcheck="false" autocomplete="off" aria-describedby="hint" placeholder="1998, 2004, 2010, 2016, 2022"></textarea>
    <p id="hint">${copy.hint}</p>`);
  const poster = pagePath('poster', language);
  const exampleAge = REPORT_YEAR - 2010 + 18;
  const intro = `<p class="lead">${pages.age[language].summary}</p>${form}`;
  if (language === 'zh-TW') return intro + `
    <h2>範例裡的 ${exampleAge} 歲怎麼算？</h2>
    <p>五首歌分別在 1998、2004、2010、2016 和 2022 年發行，平均是 2010 年。假設你在 2010 年滿 18 歲，到了 ${REPORT_YEAR} 年就是 ${exampleAge} 歲。</p>
    <p>Remastered 用這個數字描述你常聽哪個年代的歌。每首歌的權重相同，平均年份四捨五入。用發行年份試算，最高顯示 95 歲。</p>
    <h2>完整報告用哪個年份？</h2>
    <p>報告優先採用作曲年份，查不到才用錄音年份，最後才用發行年份。古典作品按作曲年份算，結果可能超過 95 歲。</p>
    <p>榜單裡至少要有 5 首歌查得到年份，且占全榜 60% 以上。點「計算方式」就能核對這些年份。平均年份也用來挑<a href="${poster}">唱片背面的歌</a>。</p>`;
  return intro + (language === 'zh' ? `
    <h2>示例里的 ${exampleAge} 岁怎么算？</h2>
    <p>五首歌分别发行于 1998、2004、2010、2016 和 2022 年，平均是 2010 年。假设你在 2010 年满 18 岁，到了 ${REPORT_YEAR} 年就是 ${exampleAge} 岁。</p>
    <p>Remastered 用这个数字描述你常听哪个年代的歌。播放次数不影响结果。平均年份四舍五入，用发行年份试算最高显示 95 岁。</p>
    <h2>完整报告用哪个年份？</h2>
    <p>报告优先用作曲年份，查不到再用录音年份，最后才用发行年份。古典作品按作曲年份算，结果可能超过 95 岁。</p>
    <p>榜单里至少要有 5 首歌查得到年份，而且要占全榜的 60% 以上。点「怎么算的」可以核对这些年份。平均年份还用来挑<a href="${poster}">唱片背面的歌</a>。</p>` : `
    <h2>Why does the example give ${exampleAge} years?</h2>
    <p>The five release years are 1998, 2004, 2010, 2016, and 2022. Their average is 2010. Someone who turned 18 in 2010 turns ${exampleAge} in ${REPORT_YEAR}.</p>
    <p>Listening age describes the era of your music. Play counts have no effect. Remastered rounds the average year to the nearest whole year and caps this estimate at 95.</p>
    <h2>Which dates does the full report use?</h2>
    <p>The full report checks the composition year first, then the recording year, then the release year. A classical work with a known composition date can put your listening age above 95.</p>
    <p>At least five songs need dates, and those songs must cover 60% or more of the chart. You can check the dates in your report. The average year also helps pick <a href="${poster}">the B-side of your poster</a>.</p>`);
}
