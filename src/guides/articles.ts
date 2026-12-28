import { DAILY_TRACKS_CSV } from '../lib/history-files';
import { REPORT_YEAR } from '../lib/season';
import { pagePath, type Language } from './pages';

export function replayGuide(language: Language) {
  const time = pagePath('time', language);
  const history = pagePath('history', language);
  if (language === 'zh-TW') return `
    <p class="lead">用訂閱 Apple Music 的帳號登入 <a href="https://replay.music.apple.com/">音樂回憶</a>，點「馬上回顧」。</p>
    <h2>在手機上查歷年排行榜</h2>
    <ol>
      <li>開啟「音樂」App，在「首頁」往下捲到「音樂回憶」。</li>
      <li>點「音樂回憶 ${REPORT_YEAR}」查看聆聽時間和排行榜。從右上角切換年份。</li>
      <li>要重聽那一年的歌，回到「音樂回憶」，把該年的播放列表加入資料庫。</li>
    </ol>
    <p>「歷年音樂回憶」從訂閱那天算起。要算上個月<a href="${time}">每天平均聽多久</a>，用月榜的分鐘數。</p>
    <h2>找不到音樂回憶</h2>
    <p>確認目前帳號的 Apple Music 訂閱仍然有效。Apple 要累積足夠的聆聽記錄才會產生排行榜。每部聽歌的裝置都要開啟「使用聆聽記錄」。</p>
    <ul>
      <li>iPhone 和 iPad 在「設定」中點「App」，再選「音樂」。</li>
      <li>Mac 在「音樂」的「設定」中選「一般」。</li>
      <li>Android 在 Apple Music 的「更多」選單中點「設定」。</li>
    </ul>
    <h2>Remastered 顯示的年份不同</h2>
    <p>Remastered 讀取 Apple 開放給第三方的最新年榜，年份可能跟 App 裡不同。要查今年哪幾天有聽歌，可以<a href="${history}">匯入播放紀錄</a>。</p>
    <p class="source"><a href="https://support.apple.com/zh-tw/109356">Apple 支援提供的音樂回憶說明</a></p>`;
  return language === 'zh' ? `
    <p class="lead">用订阅 Apple Music 的账号登录<a href="https://replay.music.apple.com/">音乐回忆</a>，点「进入」。</p>
    <h2>在手机上查往年的榜单</h2>
    <ol>
      <li>打开 Apple Music，在「主页」往下滑到「音乐回忆」。</li>
      <li>点「音乐回忆 ${REPORT_YEAR}」查看听歌时长和榜单。右上角可以切换年份。</li>
      <li>要重听那一年的歌，回到「音乐回忆」，把那年的歌单加入资料库。</li>
    </ol>
    <p>「所有时间」从订阅那天算起。要算上个月<a href="${time}">平均每天听了多久</a>，用月榜上的分钟数。</p>
    <h2>找不到音乐回忆</h2>
    <p>确认当前账号的 Apple Music 订阅仍然有效。Apple 要积累足够的听歌记录才会生成榜单。每台听歌的设备都要打开「使用听歌历史记录」。</p>
    <ul>
      <li>iPhone 和 iPad 在「设置」里点「App」，再选「音乐」。</li>
      <li>Mac 在「音乐」的「设置」里选「通用」。</li>
      <li>安卓在 Apple Music 的「更多」菜单里点「设置」。</li>
    </ul>
    <h2>Remastered 显示的是另一年</h2>
    <p>Remastered 读取 Apple 向第三方提供的最新年榜，年份有时和 App 里不同。要看今年哪些天听过歌，可以<a href="${history}">导入播放历史</a>。</p>
    <p class="source"><a href="https://support.apple.com/zh-cn/109356">Apple 官方的音乐回忆说明</a></p>` : `
    <p class="lead">Sign in to <a href="https://replay.music.apple.com/">Apple Music Replay</a> with the Apple Account you use for your subscription. Choose <strong>Jump In</strong>.</p>
    <h2>Find an older playlist on your phone</h2>
    <ol>
      <li>Open Apple Music. On the Home tab, scroll down to Replay.</li>
      <li>Tap Replay ${REPORT_YEAR} to see your listening time and charts. Use the menu at the top right to switch years.</li>
      <li>Go back to the Replay section to add that year's playlist to your library.</li>
    </ol>
    <p>All Time counts plays since you subscribed. To <a href="${time}">calculate your daily average</a> for last month, use the minutes on the monthly chart.</p>
    <h2>If Replay is missing</h2>
    <p>Check that the account you signed in with has an active subscription. Apple needs enough plays to build your chart. Turn on <strong>Use Listening History</strong> on each device.</p>
    <ul>
      <li>On iPhone or iPad, open Settings, then Apps, then Music.</li>
      <li>On Mac, open Settings in Music and select General.</li>
      <li>On Android, open the More menu in Apple Music and choose Settings.</li>
    </ul>
    <h2>If Remastered shows a different year</h2>
    <p>Remastered reads the latest annual chart Apple shares with third-party apps. Your Apple Music app may already show a newer one. To see which days you listened this year, <a href="${history}">import your listening history</a>.</p>
    <p class="source"><a href="https://support.apple.com/en-us/109356">Apple's guide to Replay</a></p>`;
}

const files = [
  {
    name: DAILY_TRACKS_CSV,
    zh: '一行可以包含同一首歌当天的多次播放，列出总次数和总时长。',
    'zh-TW': '同一首歌當天的多次播放可以合成一筆，列出總次數和總時長。',
    en: 'One row can cover several plays of a song on the same day. The row already includes their combined duration.',
  },
  {
    name: 'Apple Music Play Activity.csv',
    zh: '只统计时长大于零的 PLAY_END 记录。暂停或跳过也可能留下一条。',
    'zh-TW': '只計算播放時間大於零的 PLAY_END 事件。暫停或跳過歌曲也可能結束一次播放。',
    en: 'Only PLAY_END events with positive duration count. A pause or skip can end a play.',
  },
  {
    name: 'Apple Music - Track Play History.csv',
    zh: '有曲目和最后播放时间，没有听歌时长。',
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
  const replay = pagePath('replay', language);
  const time = pagePath('time', language);
  if (language === 'zh-TW') return `
    <p class="lead">Apple 的 ZIP 可以直接匯入，免解壓縮。只想查年度排行榜，可以先看<a href="${replay}">如何開啟音樂回憶</a>。</p>
    <a class="action" href="/#import">匯入播放紀錄</a>
    <h2>向 Apple 申請資料拷貝</h2>
    <ol>
      <li>登入 <a href="https://privacy.apple.com/">Apple 資料與隱私權</a>，選擇取得資料拷貝。</li>
      <li>勾選「Apple 媒體服務資訊」。英文介面寫的是 Apple Media Services information。</li>
      <li>設定單一檔案的大小上限，送出申請。收到通知後，下載含有 Apple Music 播放紀錄的 ZIP。</li>
    </ol>
    <h2>ZIP 裡的四種播放紀錄</h2>
    <p>如果只匯入一份 CSV，請在 <strong>Apple Music Activity</strong> 資料夾裡優先選擇 <code>${DAILY_TRACKS_CSV}</code>。這份檔案按日統計每首歌的播放次數和聆聽時間。</p>
    <p>直接匯入 ZIP 時，Remastered 會先讀取每日統計，再用同一個資料夾裡的近期播放紀錄補上截止日之後的播放。</p>
    ${formats}
    <h2>播放次數怎麼跟音樂回憶不同？</h2>
    <p>同一首歌暫停幾次，可能就有好幾筆播放結束紀錄。每日統計則會把當天的播放次數合在一起。打開報告裡的「了解更多」可以核對資料來源和起訖日期。</p>
    <p>從首頁匯入會統計 ${REPORT_YEAR} 年。如果已開啟年榜，就按年榜的年份篩選。合併時，排名沿用 Apple 的年榜，次數、分鐘數和聆聽天數取自檔案。用聆聽天數就能算出<a href="${time}">有聽歌的日子平均聽多久</a>。</p>
    <h2>哪些資料會傳給 Apple？</h2>
    <p>檔案和每筆播放紀錄都留在瀏覽器裡。查詢封面時，Remastered 會把歌曲 ID 傳給 Apple。選檔前可以取消勾選這個選項。</p>
    <p>依歌名查詢預設關閉。開啟後，遇到缺少封面的歌曲，Remastered 會將歌名和藝人或專輯名稱傳給 Apple。</p>
    <p class="source"><a href="https://support.apple.com/zh-tw/102283">Apple 資料與隱私權工具說明</a></p>`;
  return language === 'zh' ? `
    <p class="lead">拿到 Apple 的 ZIP 后可以直接导入，不用解压。只想看年榜，可以先看<a href="${replay}">怎么打开音乐回忆</a>。</p>
    <a class="action" href="/#import">导入播放历史</a>
    <h2>向 Apple 申请数据副本</h2>
    <ol>
      <li>登录 <a href="https://privacy.apple.com/">Apple 数据和隐私</a>，选择获取数据副本。</li>
      <li>勾选「Apple 媒体服务信息」。英文界面里叫 Apple Media Services information。</li>
      <li>选好单个文件的大小上限，提交申请。收到通知后，下载含 Apple Music 播放历史的 ZIP。</li>
    </ol>
    <h2>ZIP 里的四种播放记录</h2>
    <p>只导入一份 CSV 时，优先选 <strong>Apple Music Activity</strong> 文件夹里的 <code>${DAILY_TRACKS_CSV}</code>。这张表按天统计每首歌的播放次数和时长。</p>
    <p>直接导入 ZIP 时，Remastered 会先读逐日表，再用同一文件夹里的近期播放记录补上逐日表截止日之后的播放。</p>
    ${formats}
    <h2>播放次数为什么和年榜对不上？</h2>
    <p>一首歌暂停几次，可能就有好几条播放结束记录。逐日表会把当天的播放次数合在一起。打开报告里的「了解更多」，先核对数据来源和起止日期。</p>
    <p>从首页导入会统计 ${REPORT_YEAR} 年。已经打开年榜时，按榜单年份筛选。合并后，排名沿用 Apple 的年榜，次数、分钟数和听歌天数来自文件。用听歌天数可以算出<a href="${time}">有听歌的日子平均听了多久</a>。</p>
    <h2>哪些数据会发给 Apple？</h2>
    <p>文件和每条播放记录都留在浏览器里。查封面时，Remastered 会把歌曲 ID 发给 Apple。选文件前可以取消勾选这项功能。</p>
    <p>按歌名补查默认关闭。打开后，遇到缺封面的歌，Remastered 会把歌名和艺人或专辑名发给 Apple。</p>
    <p class="source"><a href="https://support.apple.com/zh-cn/102283">Apple 数据和隐私工具说明</a></p>` : `
    <p class="lead">You can import the ZIP from Apple without extracting the files. For the annual chart, see <a href="${replay}">how to find Replay</a>.</p>
    <a class="action" href="/#import">Import listening history</a>
    <h2>Request a copy from Apple</h2>
    <ol>
      <li>Sign in to <a href="https://privacy.apple.com/">Apple Data and Privacy</a> and request a copy of your data.</li>
      <li>Select <strong>Apple Media Services information</strong>. Choose a maximum file size and submit the request.</li>
      <li>When Apple notifies you, download the ZIP that contains your Apple Music history.</li>
    </ol>
    <h2>Which CSV should I use?</h2>
    <p>For a single CSV, choose <code>${DAILY_TRACKS_CSV}</code> in the <strong>Apple Music Activity</strong> folder. It lists each track’s play count and listening time by day.</p>
    <p>When you import the ZIP, Remastered checks the daily totals first. If the same folder includes recent plays, it can fill in days after the daily file ends.</p>
    ${formats}
    <h2>Why do my play counts differ from Replay?</h2>
    <p>Pausing a song several times can produce several end events. The daily file groups plays of the same song together. Check the source and date range in your report.</p>
    <p>Imports from the home page cover ${REPORT_YEAR}. If you have a chart open, Remastered uses that year. In a combined report, Apple sets the rankings. Your file supplies play counts, minutes, and the days you listened. Use those days to <a href="${time}">calculate your daily average</a>.</p>
    <h2>What goes to Apple?</h2>
    <p>Your file and individual plays stay in your browser. To get cover art, Remastered sends track IDs to Apple. You can turn off this lookup before you choose a file.</p>
    <p>Title search is off by default. If you turn it on, Remastered sends Apple the title and artist or album name for songs missing artwork.</p>
    <p class="source"><a href="https://support.apple.com/en-us/102283">Apple's data and privacy tools</a></p>`;
}

export function posterGuide(language: Language) {
  const [alt, caption] = {
    zh: ['示例唱片。正面是第 1 名 Feather，背面是第 91 名 Looped。', '示例海报，使用模拟榜单和封面插画。'],
    'zh-TW': ['範例唱片。正面是第 1 名 Feather，背面是第 91 名 Looped。', '範例海報，使用模擬排行榜和封面插畫。'],
    en: ['Sample poster with Feather at number 1 and Looped at number 91.', 'Sample chart with illustrated covers and simulated rankings.'],
  }[language];
  const poster = `<figure><a href="/?demo=crate"><img src="/docs/sample.png" width="1080" height="1920" alt="${alt}"></a>
    <figcaption>${caption}</figcaption></figure>`;
  const age = pagePath('age', language);
  if (language === 'zh-TW') return `
    ${poster}
    <p class="lead"><a href="/?demo=crate">範例排行榜</a>的第一名是 Nujabes 的《Feather》。翻到背面，是第 91 名的《Looped》。</p>
    <h2>為什麼是第 91 名？</h2>
    <p>這張榜單的平均年份是 2013.79，四捨五入為 2014 年。《Looped》正好在那年發行。</p>
    <p>Remastered 把第一名放在正面，再從其他錄音裡挑年份最接近平均值的那首。差距相同就選排名較高的。年份不足時依排名挑選。只有一首錄音時，海報只有正面。</p>
    <p><a href="${age}">音樂年齡</a>也用到這個平均年份。</p>
    <h2>分別儲存正面和背面</h2>
    <ol>
      <li><a href="/">連接 Apple Music</a> 或<a href="/#import">匯入播放紀錄</a>。</li>
      <li>到報告最後一頁，點「分享」儲存畫面上的這一面。翻面後再存一次。</li>
      <li>手機沒跳出分享選單時，可以長按預覽圖或選擇下載。每張圖都是 1080 × 1920 的 PNG。</li>
    </ol>
    <p>要單獨保留一張圖表，在該章節點「儲存圖片」。分享前記得檢查專輯封面上有沒有印著歌名或藝人姓名。</p>`;
  return language === 'zh' ? `
    ${poster}
    <p class="lead"><a href="/?demo=crate">示例榜单</a>的第一名是 Nujabes 的《Feather》。翻到背面，是第 91 名的《Looped》。</p>
    <h2>为什么是第 91 名？</h2>
    <p>这张榜单的平均年份是 2013.79，四舍五入到 2014 年。《Looped》正好发行于那一年。</p>
    <p>Remastered 把第一名放在正面，再从其他录音里挑年份最接近平均值的那首。差距相同就选排名靠前的。年份不足时按排名选。只有一首录音时，海报只有正面。</p>
    <p>算<a href="${age}">音乐年龄</a>也用这个平均年份。</p>
    <h2>分别保存正面和背面</h2>
    <ol>
      <li><a href="/">连接 Apple Music</a> 或<a href="/#import">导入播放历史</a>。</li>
      <li>到报告最后一页，点「分享」保存当前这一面。翻面后再存一次。</li>
      <li>手机没弹出分享面板时，可以长按预览图或选择下载。每张图都是 1080 × 1920 的 PNG。</li>
    </ol>
    <p>要单独存一张图表，在对应章节点「保存」。分享前看一眼封面，有些专辑会把艺人或作品名印在上面。</p>` : `
    ${poster}
    <p class="lead">"Feather" by Nujabes tops the <a href="/?demo=crate">sample chart</a>. The B-side is "Looped" by Kiasmos, number 91.</p>
    <h2>Why number 91?</h2>
    <p>The average year on this chart is 2013.79. That rounds to 2014, the year "Looped" came out.</p>
    <p>Remastered reserves the A-side for the top song. It picks the other recording closest to the rounded year for the B-side. The higher rank breaks a tie. If too few songs have dates, Remastered takes the next recording in chart order. If there is only one recording, the poster has one side.</p>
    <p>The same average year determines your <a href="${age}">listening age</a>.</p>
    <h2>Save both sides</h2>
    <ol>
      <li><a href="/">Connect Apple Music</a> or <a href="/#import">import your listening history</a>.</li>
      <li>Go to the last page of your report. Choose <strong>Share</strong> to save the visible side. Flip the record and repeat.</li>
      <li>If the share sheet stays closed, press and hold the preview or choose Download. Each PNG measures 1080 × 1920 pixels.</li>
    </ol>
    <p>To keep a single chart, choose <strong>Save</strong> on that chapter. Check album covers for artist and song names before you share.</p>`;
}
