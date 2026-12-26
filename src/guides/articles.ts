import { REPORT_YEAR } from '../lib/season';
import { pagePath, type Language } from './pages';

export function replayGuide(language: Language) {
  const time = pagePath('time', language);
  const history = pagePath('history', language);
  if (language === 'zh-TW') return `
    <p class="lead">用瀏覽器開啟 <a href="https://replay.music.apple.com/">Apple Music 音樂回憶</a>，登入訂閱 Apple Music 的 Apple 帳號。點「馬上回顧」就能看到你的聆聽統計資料。</p>
    <h2>在手機上找今年和過去幾年的排行榜</h2>
    <ol>
      <li>開啟「音樂」App，在「首頁」往下捲動，找到「音樂回憶」。</li>
      <li>點「音樂回憶 ${REPORT_YEAR}」就能查看聆聽時間、最常聽的歌曲和藝人。右上角可以切換年份。</li>
      <li>想重聽當年最愛的歌？回到「音樂回憶」區塊，把那一年的播放列表加入資料庫。</li>
    </ol>
    <p>找某個月一直在聽的歌，可以先看月榜。年榜涵蓋一整年，「歷年音樂回憶」則從開始訂閱時算起。用<a href="${time}">聽歌時間換算器</a>算每天平均聽多久時，記得填入對應的天數。</p>
    <h2>看不到音樂回憶怎麼辦？</h2>
    <p>先確認帳號和訂閱狀態。累積足夠的聆聽記錄後，Apple 才會產生排行榜。接著確認每部裝置都有開啟「使用聆聽記錄」。</p>
    <ul>
      <li>iPhone 或 iPad 在「設定」中點「App」，再選「音樂」。</li>
      <li>Mac 在「音樂」的「設定」中選「一般」。</li>
      <li>Android 在 Apple Music 的「更多」選單中點「設定」。</li>
    </ul>
    <h2>為什麼這裡顯示的年份不同？</h2>
    <p>Remastered 是獨立製作的報告。連線後會讀取 Apple 目前提供的最新年榜，請以報告標示的年份為準。想查看每天的聆聽情形，可以<a href="${history}">匯入播放紀錄</a>。沒有訂閱也能先看<a href="/?demo=crate">範例報告</a>。</p>
    <p class="source"><a href="https://support.apple.com/zh-tw/109356">Apple 支援的音樂回憶說明</a></p>`;
  return language === 'zh' ? `
    <p class="lead">在浏览器打开 <a href="https://replay.music.apple.com/">Apple Music 音乐回忆</a>，用订阅 Apple Music 的 Apple 账户登录。选「进入」就能看到自己的收听统计。</p>
    <h2>在手机上找今年和往年的榜单</h2>
    <ol>
      <li>打开 Apple Music，切到「主页」，向下滑到「音乐回忆」。</li>
      <li>点「音乐回忆 ${REPORT_YEAR}」查看今年的总时长、常听歌曲和艺人。右上角可以换年份。</li>
      <li>想重听一整年的歌？回到「音乐回忆」区域，把对应年份的歌单加入资料库。</li>
    </ol>
    <p>月榜适合找某段时间反复听的歌。年榜看一整年。「所有时间」则从你开始订阅时算起。用<a href="${time}">时长换算器</a>算日均时，记得选对应的天数。</p>
    <h2>看不到音乐回忆怎么办？</h2>
    <p>先确认账户和订阅。Apple 需要足够的听歌记录才会生成榜单。再检查每台听歌设备上的「使用听歌历史记录」开关。</p>
    <ul>
      <li>iPhone 或 iPad 在「设置」里打开「App」，再选「音乐」。</li>
      <li>Mac 在「音乐」的「设置」里打开「通用」。</li>
      <li>安卓在 Apple Music 的「更多」菜单里打开「设置」。</li>
    </ul>
    <h2>为什么本站显示的是另一年？</h2>
    <p>Remastered 是独立制作的报告。连接后，本站读取 Apple 提供的最新可用年榜，年份以报告上标注的为准。要看逐日记录，可以<a href="${history}">导入播放历史</a>。没有订阅也可以先看<a href="/?demo=crate">示例报告</a>。</p>
    <p class="source"><a href="https://support.apple.com/zh-cn/109356">Apple 支持提供的音乐回忆说明</a></p>` : `
    <p class="lead">Open <a href="https://replay.music.apple.com/">Apple Music Replay</a> in a browser. Sign in with the Apple Account you use for your subscription and choose <strong>Jump In</strong>.</p>
    <h2>Find this year’s chart and past playlists on your phone</h2>
    <ol>
      <li>Open Apple Music, go to Home, and scroll to the Replay section.</li>
      <li>Tap Replay ${REPORT_YEAR} to see your listening time, top songs, and artists. Use the menu at the top right to switch years.</li>
      <li>To play a year again, go back to the Replay section and add that year’s playlist to your library.</li>
    </ol>
    <p>Check the monthly charts to find a song you kept coming back to for a few weeks. The annual chart covers one year. All Time goes back to the start of your subscription. Choose the matching number of days in the <a href="${time}">listening time calculator</a>.</p>
    <h2>What if Replay is missing?</h2>
    <p>Check your subscription and account. Apple needs enough listening history to build a chart. Look for <strong>Use Listening History</strong> on each device you play music on.</p>
    <ul>
      <li>On iPhone or iPad, open Settings, select Apps, then Music.</li>
      <li>On Mac, open Settings in Music and select General.</li>
      <li>On Android, open the More menu in Apple Music and choose Settings.</li>
    </ul>
    <h2>Why does Remastered show a different year?</h2>
    <p>Remastered is an independent project. It shows the latest annual chart Apple makes available to it. Check the year printed on your report. For day-by-day stats, <a href="${history}">import your listening history</a>. You can also <a href="/?demo=crate">try a sample report</a> without a subscription.</p>
    <p class="source"><a href="https://support.apple.com/en-us/109356">Apple’s guide to Replay</a></p>`;
}

const files = [
  {
    name: 'Apple Music - Play History Daily Tracks.csv',
    zh: '同一天的同一首歌可能只占一行。读取该行的播放次数和合计时长。',
    'zh-TW': '同一天播放同一首歌，可能只留下單筆紀錄。讀取該筆的播放次數和總時長。',
    en: 'One row can cover several plays of a song on the same day. The row already includes their combined duration.',
  },
  {
    name: 'Apple Music Play Activity.csv',
    zh: '只统计有时长的 PLAY_END 事件。暂停和跳过也可能结束一次播放。',
    'zh-TW': '只計算播放時間大於零的 PLAY_END 事件。暫停或跳過歌曲也可能結束一次播放。',
    en: 'Only PLAY_END events with positive duration count. A pause or skip can end a play.',
  },
  {
    name: 'Apple Music - Track Play History.csv',
    zh: '能看曲目和最后播放时间，文件里没有收听时长。',
    'zh-TW': '可以查看曲目和最後播放時間，檔案裡沒有聆聽時長。',
    en: 'Includes tracks and last play dates, but no listening duration.',
  },
  {
    name: 'Apple Music - Recently Played Tracks.csv',
    zh: '只覆盖近期播放。合计次数和时长计在最后播放日。',
    'zh-TW': '只包含最近的播放紀錄，總次數和時長都算在最後播放的那一天。',
    en: 'Only covers recent plays. Totals are assigned to the last day you played each track.',
  },
];

export function historyGuide(language: Language) {
  const formats = `<dl>${files.map(file => `<dt><code>${file.name}</code></dt><dd>${file[language]}</dd>`).join('')}</dl>`;
  if (language === 'zh-TW') return `
    <p class="lead">只想看年度排行榜，直接<a href="${pagePath('replay', language)}">開啟音樂回憶</a>就夠了。想知道今年有幾天在聽歌、最長連續聽了幾天，就需要 Apple 的播放紀錄。</p>
    <h2>向 Apple 申請資料拷貝</h2>
    <ol>
      <li>登入 <a href="https://privacy.apple.com/">Apple 資料與隱私權</a>，選擇取得資料拷貝。</li>
      <li>勾選「Apple 媒體服務資訊」（Apple Media Services information），選擇單一檔案的大小上限，再送出申請。</li>
      <li>收到 Apple 通知後，下載含有播放紀錄的檔案。可以直接選取 ZIP，不必解壓縮，也能單獨匯入 CSV。</li>
    </ol>
    <a class="action" href="/#import">匯入播放紀錄</a>
    <h2>有好幾份檔案，該選哪一份？</h2>
    <p>一次選一個 ZIP 就好。從首頁匯入會讀取 ${REPORT_YEAR} 年的紀錄。如果已經開啟 Apple 年榜，就依年榜的年份篩選。Remastered 會按照以下順序找出含有當年紀錄的檔案，避免重複計算同一次播放。</p>
    ${formats}
    <h2>為什麼和音樂回憶的數字不同？</h2>
    <p>一首歌暫停三次，可能留下好幾筆播放結束紀錄。每日統計則可能把多次播放合併在一起。先到「計算方式」核對資料來源和起訖日期。Apple 年榜沒有提供確切的截止日期，看到十二月的紀錄也不代表涵蓋整個月。</p>
    <p>合併同一年份的報告時，排名沿用 Apple 的榜單，播放次數、分鐘數和聆聽天數來自檔案。用<a href="${pagePath('time', language)}">聽歌時間換算器</a>填入實際天數，就能算出這段期間每天平均聽多久。</p>
    <h2>檔案會上傳嗎？</h2>
    <p>ZIP、CSV 和每筆播放紀錄都留在瀏覽器裡。線上曲庫會用曲目 ID 向 Apple 查詢封面和歌曲資料，可以在選取檔案前關閉。依歌名搜尋預設為關閉，開啟後才會把缺少封面的歌名和藝人或專輯名稱傳給 Apple。</p>
    <p class="source"><a href="https://support.apple.com/zh-tw/102283">Apple 的資料與隱私權工具說明</a></p>`;
  return language === 'zh' ? `
    <p class="lead">只想看年榜，直接<a href="${pagePath('replay', language)}">打开音乐回忆</a>就够了。想知道这一年有多少天在听歌，最长连续听了多久，就需要 Apple 的播放记录。</p>
    <h2>向 Apple 申请一份副本</h2>
    <ol>
      <li>登录 <a href="https://privacy.apple.com/">Apple 数据和隐私</a>，选择获取数据副本。</li>
      <li>勾选「Apple 媒体服务信息」（Apple Media Services information），选好分卷大小并提交申请。</li>
      <li>等 Apple 通知文件就绪，下载含播放历史的分卷。可直接选 ZIP，无需解压，也可单独导入 CSV。</li>
    </ol>
    <a class="action" href="/#import">导入播放历史</a>
    <h2>有好几张表，该选哪张？</h2>
    <p>一次选一个 ZIP 即可。首页导入只看 ${REPORT_YEAR} 年。若先打开了 Apple 年榜，则按榜单年份筛选。程序会依次找有该年记录的表，避免把不同表里的同一批播放加好几遍。</p>
    ${formats}
    <h2>为什么和 Replay 数字对不上？</h2>
    <p>一首歌暂停三次，可能留下好几条结束记录。逐日表则可能把几次播放合在一起。先在「怎么算的」里核对来源和首末日期。Apple 年榜没有提供准确截止日，看到十二月的记录也不代表覆盖整月。</p>
    <p>合并同年报告时，排名沿用 Apple 的榜单，播放次数、分钟数和收听天数来自文件。只想看某个时段？用<a href="${pagePath('time', language)}">听歌时长换算器</a>按实际天数算日均。</p>
    <h2>文件会传出去吗？</h2>
    <p>ZIP、CSV 和逐条记录留在浏览器里。在线曲库会用曲目 ID 向 Apple 查询封面和资料，可以在选文件前关闭。按歌名补查默认关闭，开启后才会把缺少封面的歌名和艺人或专辑名发给 Apple。</p>
    <p class="source"><a href="https://support.apple.com/zh-cn/102283">Apple 的数据和隐私工具说明</a></p>` : `
    <p class="lead">For your annual chart, <a href="${pagePath('replay', language)}">open Replay</a>. To count your listening days or see how long your longest streak lasted, start with a copy of your listening history.</p>
    <h2>Request a copy from Apple</h2>
    <ol>
      <li>Sign in to <a href="https://privacy.apple.com/">Apple Data and Privacy</a> and choose to get a copy of your data.</li>
      <li>Select <strong>Apple Media Services information</strong>. Choose a maximum file size and submit the request.</li>
      <li>When Apple lets you know the files are ready, download the part with your listening history. Choose the ZIP as it is, or use an individual CSV.</li>
    </ol>
    <a class="action" href="/#import">Import listening history</a>
    <h2>Which file should I use?</h2>
    <p>Choose one ZIP. An import from the home page covers ${REPORT_YEAR}. If an Apple chart is open, its year takes precedence. Remastered looks for rows in that year in the following order to avoid counting the same plays across multiple files.</p>
    ${formats}
    <h2>Why do my totals differ from Replay?</h2>
    <p>Pausing a song several times can leave multiple end events, while a daily file may group several plays together. Check the source and date range in the report. Apple doesn’t supply an exact cutoff for its annual chart. A December entry might cover only part of the month.</p>
    <p>When you combine sources for the same year, Apple supplies the rankings. Play counts, minutes, and listening days come from the file. Use the <a href="${pagePath('time', language)}">listening time calculator</a> for a daily average over the period you actually have.</p>
    <h2>Does my file leave the browser?</h2>
    <p>The ZIP, CSV, and individual plays stay in your browser. You can switch off catalog lookups before choosing a file. When enabled, they send track IDs to Apple for artwork and details. A separate, optional search sends missing track titles and artist or album names to Apple. It’s off by default.</p>
    <p class="source"><a href="https://support.apple.com/en-us/102283">Apple’s data and privacy tools</a></p>`;
}

export function posterGuide(language: Language) {
  const [alt, caption] = {
    zh: ['示例唱片。正面是第 1 名 Feather，背面是第 91 名 Looped。', '「什么都听」示例，使用模拟榜单和绘制的封面。'],
    'zh-TW': ['範例唱片。正面是第 1 名 Feather，背面是第 91 名 Looped。', '「什麼都聽」範例，使用模擬排行榜和繪製的封面。'],
    en: ['Sample poster with Feather at number 1 and Looped at number 91.', 'Sample chart with illustrated covers and simulated rankings.'],
  }[language];
  const poster = `<figure><a href="/?demo=crate"><img src="/docs/sample.png" width="1080" height="1920" alt="${alt}"></a>
    <figcaption>${caption}</figcaption></figure>`;
  const age = pagePath('age', language);
  if (language === 'zh-TW') return `
    ${poster}
    <p class="lead">在「什麼都聽」的<a href="/?demo=crate">範例報告</a>中，Nujabes 的《Feather》拿下第一名。跟它一起印在海報上的，卻是第 91 名的《Looped》。</p>
    <h2>為什麼是第 91 名？</h2>
    <p>整張榜單的平均年份是 2013.79，四捨五入就是 2014 年。《Looped》剛好在那一年發行。Remastered 先把第一名留給正面，再從其他錄音中找出最接近平均年份的那首。如果相差的年數一樣，就選排名較高的。年份資料不足時會依排名挑選，只有一首錄音可用時就只做正面。</p>
    <p>用<a href="${age}">音樂年齡計算機</a>試算你常聽的歌。喜歡古典樂的話，也可以看看<a href="/?demo=classical">音樂會節目單版面</a>。</p>
    <h2>把喜歡的那一面存下來</h2>
    <ol>
      <li>在<a href="/">首頁</a>連接 Apple Music，或<a href="/#import">匯入播放紀錄</a>。想先試試，可以直接開啟上面的範例。</li>
      <li>翻到報告最後一頁，切換唱片正反面。點「分享」匯出目前顯示的那一面。要單獨保留某張圖表，可在該章節點「儲存圖片」。</li>
      <li>在手機的分享選單中儲存圖片。若選單沒有出現，可以長按預覽圖或選擇下載。匯出的圖片為 1080 × 1920 的 PNG。</li>
    </ol>
    <p>分享前先看一下封面，原版專輯封面可能印有藝人和作品名稱。範例海報上會標示「範例」。</p>`;
  return language === 'zh' ? `
    ${poster}
    <p class="lead">在「什么都听」的<a href="/?demo=crate">示例报告</a>中，Nujabes 的《Feather》排第一。与它一起印上海报的，是排在第 91 名的《Looped》。</p>
    <h2>为什么选第 91 名？</h2>
    <p>这张榜单的平均年份是 2013.79，四舍五入到 2014 年。《Looped》正好发行于那一年。Remastered 会先留出榜首，再从其他录音里找最接近平均年份的那首。距离相同就选排名靠前的。年份不足时按名次选，只有一首可用录音时只做正面。</p>
    <p>用<a href="${age}">音乐年龄计算器</a>试试你的常听歌曲。古典乐迷还可以看看<a href="/?demo=classical">音乐会节目单版式</a>。</p>
    <h2>把想要的一面存下来</h2>
    <ol>
      <li>在<a href="/">首页</a>连接 Apple Music，或<a href="/#import">导入播放历史</a>。想先试试，可以直接打开上面的示例。</li>
      <li>翻到报告末页，切换唱片正反面。点「分享」导出当前展示的一面。想单独保留某张图表，在对应章节点「保存」。</li>
      <li>在手机分享面板中存储图片。如果没有弹出面板，可以长按预览图或选择下载。导出图片为 1080 × 1920 的 PNG。</li>
    </ol>
    <p>分享前看一眼封面。原版专辑图上可能印着艺人和作品名。示例海报有「示例」标记。</p>` : `
    ${poster}
    <p class="lead">In the <a href="/?demo=crate">sample report</a>, “Feather” by Nujabes takes first place. Its partner on the poster is “Looped” by Kiasmos, all the way down at number 91.</p>
    <h2>Why number 91?</h2>
    <p>The average year on this chart is 2013.79. That rounds to 2014, the year “Looped” came out. Remastered sets the top recording aside, then finds another recording closest to the rounded year. The higher rank breaks a tie. With too few dates, it uses chart order. With only one recording, you get a single side.</p>
    <p>Try your own release years in the <a href="${age}">listening age calculator</a>. For a different layout, see the <a href="/?demo=classical">concert program sample</a>.</p>
    <h2>Save either side</h2>
    <ol>
      <li><a href="/">Connect Apple Music</a>, <a href="/#import">import your listening history</a>, or open the sample above.</li>
      <li>Go to the last page, flip the record, and choose Share to export the side on display. To keep a chart instead, use Save on that chapter.</li>
      <li>Save the image from your phone’s share sheet. If the sheet doesn’t open, press and hold the preview or choose the download option. The image is a 1080 × 1920 PNG.</li>
    </ol>
    <p>Check the cover art before sharing. Original album covers can include artist and track names. Sample reports carry a sample label.</p>`;
}
