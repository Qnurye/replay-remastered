# Replay ’26 Remastered

**Apple Music 年度报告，本该更好看。**

*A new look for your Apple Music Replay.*

[打开年度报告](https://replay.qnury.es/)

免登录示例　[爱听新歌](https://replay.qnury.es/?demo=singles)　[古典乐迷](https://replay.qnury.es/?demo=classical)　[什么都听](https://replay.qnury.es/?demo=crate)　[爱听老歌](https://replay.qnury.es/?demo=oldies)

按流派看示例　[摇滚](https://replay.qnury.es/?demo=rock)　[爵士](https://replay.qnury.es/?demo=jazz)　[嘻哈](https://replay.qnury.es/?demo=hiphop)　[Techno](https://replay.qnury.es/?demo=electronic)　[K-Pop](https://replay.qnury.es/?demo=kpop)　[R&B](https://replay.qnury.es/?demo=rnb)　[电影原声](https://replay.qnury.es/?demo=soundtrack)　[粤语歌](https://replay.qnury.es/?demo=cantopop)

<img src="docs/sample.png" width="270" alt="什么都听示例海报。正面是第 1 名，背面是第 91 名，封面由程序绘制。" />

末页把 Apple Music 年度榜做成一张双面唱片。正面放听得最多的歌。翻到背面，可能是一首早就被你忘在榜单深处的录音。在「什么都听」的示例里，它排第 91 名。

- **色带**按榜单顺序排列前 100 首的封面颜色。底色接近灰色时，会参考同一张封面的其他配色。滑动唱片就能换歌，导出的首屏海报跟随选中的封面、曲名和配色。榜单名次不会改变。
- **试听**默认静音。连接 Apple Music 后，可以在观看提示里选择「开启音乐」，也可以点报告右上角的音符，开始或继续试听当前歌曲。再点一次只会静音，播放进度会继续走。第一页的播放器可以暂停、切歌和拖动进度条，静音时操作也不会出声。播放时，翻页或选歌会切到当前曲目，没有试听片段的歌曲会保持安静。
- **音乐年龄**依次参考作曲年代、标题里的录音年份和发行年份。若在平均年份那年满 18 岁，到报告年份会是几岁？至少 5 首歌有年份，且覆盖榜单的 60% 才计算。结果只描述歌单。
- **背面**从其他录音里挑出最接近平均年份的一首，距离相同时优先排名靠前的。年份不足时按名次选，没有第二首可用录音就只做单面。
- **海报**把两首歌的专辑封面摆在一起。同一张专辑只摆一次。唱片架按专辑榜顺序再选最多 12 张，跳过主封和重复专辑。Apple Music 报告使用原封面，封面上可能印有歌名和艺人。示例用程序绘制封面。本机导入可以使用 Apple 原封面，生成海报时直接从 Apple 读取图片。
- **版式**随榜单变化。古典乐用音乐会节目单，摇滚用斜切大字，爵士把字母错落地排在色块上，电影原声把封面排成一条胶片。翻面会换主封，保留版式和专辑顺序。

唱片架、新歌与旧歌、听歌画像右上角的「下载」会打开预览。点图片图标导出当前选择的 1080 × 1920 PNG，在触屏上长按图标可以先看图片。其他章节仍然直接保存图片。末页用海报下方的「分享」导出当前封面，两侧的图标可重看报告或回到首页。

浏览器支持 H.264 编码时，可以点「保存视频」生成 720 × 900 的无声 MP4。唱片架从选中的唱片开始滑动，新歌与旧歌从当前分割线位置展开两张封面，听歌画像从当前一面翻到另一面。只有一张唱片、缺少可比较的歌曲或画像没有另一面时，对应页面只提供图片。关闭预览或切到后台会停止编码。视频生成失败时仍可保存图片。

在 iPhone 和 iPad 上，可在系统分享面板选「存储图像」。安卓设备也会优先打开系统分享面板，可选操作取决于设备。如果面板打不开，可以长按大图保存或点「下载图片」。电脑上点「保存」会直接下载 PNG，末页的「分享」会优先打开系统分享面板，不支持文件分享时下载 PNG。

各章的「了解更多」会打开本章的取数方式、实际样本和缺失项。长曲名优先换行，唱片架上可以点开长标题。平板横屏把唱片和榜单并排展示。

## 数据与隐私

浏览器直接向 Apple 读取年度数据，并在本机完成分析和绘图。本站没有用户账户、报告数据库或在线海报库。海报默认印 [replay.qnury.es/26](https://replay.qnury.es/26)。通过[渠道短链接](docs/analytics.md#渠道短链接)打开时，海报沿用该地址。所有入口都打开首页，无法借此取回任意一份报告。

| 数据 | 去向 |
| --- | --- |
| Apple Music 授权 | 浏览器从 Apple 加载 MusicKit JS。Worker 的 `/token` 签发限定来源、有效期 12 小时的开发者令牌。用户令牌只用于向 Apple 请求数据，本站在当前浏览器 `localStorage` 保存登录状态及最多 48 张 Replay 封面的图片地址和底色，用于个性化首页。最长保留 30 天，在菜单退出时一并清除。 |
| 年度榜和封面 | 浏览器向 Apple 请求数据、封面及可用的试听片段。生成海报时，若浏览器无法直接读取封面，本站 `/artwork-proxy` 会用去掉查询参数的 Apple 图片地址重试。仍不可用时，主封用名次唱片套代替，唱片架跳过该图。 |
| 首页封面 | 首页莫比乌斯环优先展示报告里的专辑封面，再用歌曲封面补齐。同一张封面只加载一次，图片请求直连 Apple 且不带来源地址。纯离线导入使用本机生成的封面，导入记录及其封面信息不写入登录状态。没有个人封面时显示示例。 |
| 播放历史 | CSV 或 ZIP 在浏览器后台线程解析，文件和逐条播放记录不上传。可关闭按曲目 ID 获取封面。缺少封面时，仅在主动选择后把歌名和艺人或专辑名发给 Apple。使用统计可能包含听歌画像类别，主动打开歌曲外链会访问 Apple Music。 |
| 海报和视频 | 浏览器在本机生成图片和视频，保存和分享由你决定。 |
| 可选统计 | 生产站启用 PostHog 后，浏览器在本机保存随机访客编号、首次来源和最近已知来源，最多复用 30 天。连续 30 分钟没有事件或会话满 24 小时后更换会话编号。存储受限时仅在当前页面复用。本站不加载第三方分析脚本、不设置分析 Cookie、不录屏。 |

统计包括来源类别、已知来源域和推广标签、界面语言、设备类型、浏览器和操作系统。Worker 使用 EdgeOne 提供的国家或地区、省州和城市。由 Cloudflare 直接处理时也可以获得时区。这些字段反映网络出口的大致位置。事件还包括听歌画像类别、实际可见的章节和页面版本、前台停留、按钮和 Tab 操作、操作间隔、粗网格手势轨迹与转向次数。另记录控件类型与位置、连接阶段、导入和导出结果、页面性能与脱敏后的异常类型和本站代码位置。发送失败或页面离开时，当前标签页可暂存待发送事件，最多重试 5 分钟。

访客编号与 Apple 账号无关。Worker 不转发访客的 IP 请求头、完整浏览器标识、原始网址、令牌、输入内容、文件名和文件内容、歌名、艺人、逐条播放记录、图片、报错正文或完整堆栈。启用 DNT 或 GPC 时停止统计，并在浏览器中清除统计编号、来源记录和待发送事件。字段、查询和告警设置见 [统计说明](docs/analytics.md)。

| 事件 | 触发时机 |
| --- | --- |
| `page_view` / `landing_view` | 页面首次挂载（含示例直达） / 普通首页首次打开 |
| `$pageview` / `$pageleave` | 同一次页面打开对应的原生浏览事件 / 页面离开，翻章和弹层不增加浏览量 |
| `$autocapture` / `$web_vitals` | 脱敏的控件点击 / 浏览器支持的页面性能数值 |
| `demo_start` / `demo_end` | 打开示例 / 首次到达示例末页 |
| `chapter_view` | 一份报告或示例中首次显示某一章，仅记录序号 |
| `report_exposure` / `screen_view` | 本次报告提供的章节 / 页面或弹层每次实际进入 |
| `screen_dwell` / `screen_navigation` | 可见和活跃时间片段 / 手动翻章的起点、目标与方式 |
| `ui_action` / `gesture` | 按钮、外链和展开项操作 / 触摸、鼠标和笔的粗网格轨迹 |
| `tab_exposure` / `tab_interaction` | Tab 进入视口 / 手动尝试、结果及快速切回 |
| `connect_click` / `connect_progress` / `connect_result` | 主动连接 Apple Music / 授权、拉取、渲染阶段和前后台变化 / 最终结果及耗时 |
| `import_start` / `import_success` / `import_error` | 选择文件 / 报告生成或补充成功 / 分类型的导入失败 |
| `report_ready` / `report_end` | 当年非空个人报告打开 / 首次到达末页 |
| `poster_flip` | 每份当年个人报告首次切到海报 B 面 |
| `poster_intent` / `poster_result` | 保存或分享的意图 / 同一次操作的结果。系统正常返回也无法证明用户实际发出或存入了相册 |
| `poster_save` / `poster_share` / `poster_export_error` | 发起图片或视频下载 / 主动选择分享且系统正常返回 / 渲染、下载或分享失败 |
| `poster_visit` | 访问默认海报地址 `/26`。渠道短链接用 `page_view` 的 `link_channel` 区分 |
| `api_error` | Apple Music API 返回 401、403、429 或 5xx，按接口类别和实际影响区分 |
| `$exception` | 初始化、模块、海报故障及未捕获的异常，附类型、构建版本和最多五个本站代码位置 |

## 常见问题

**没有订阅也能体验吗？**

12 个示例都能直接打开。曲目搭配、排名、时长和配色均为模拟数据。示例末页会预先加载 MusicKit 和开发者令牌，加载失败也能看图和保存。只有主动连接才会读取个人榜单。

示例和本机报告按设备的语言地区和时区选择 Apple Music 搜索入口。点开外链时，浏览器将搜索词直接交给 Apple。来自 Apple 年榜的作品沿用原链接。

要读取自己的年度榜，需要有 Apple Music 订阅且 Apple 已提供对应的榜单。也可以用本机播放历史单独生成报告，实际章节取决于文件里的字段。

**为什么登录窗口没出现？**

有效会话可以直接恢复。在微信里点右上角的「…」，选择在浏览器中打开。其他应用可以从菜单选择浏览器，也可以在连接前复制首页链接，用 Safari 或 Chrome 打开。剪贴板不可用时会显示可选中的网址。也可以选「在这里连接」留在当前应用。

如果登录页没有出现，点「打开 Apple Music 登录页」。已经打开的登录页会回到前台。浏览器提示拦截弹窗时，允许本站打开弹窗后再试。

**输入验证码后一直转圈怎么办？**

先切回年度报告，不用刷新。本站会重新检查登录状态。

- 登录页还开着，等几秒仍未收到确认时，可以点「重新加载登录页」。如果浏览器不允许，请切回 Apple 登录页手动刷新。
- 看到「正在核对 Apple Music 账户信息」时，等 Apple 返回结果即可。核对完成后，本站会尝试关闭登录页。
- 如果已经关掉登录页，等本站检查完。仍未连接时，点「再试一次」。

等待时可点「取消本次连接」。已订阅 Apple Music 却仍看到订阅提示时，请核对登录的 Apple 账户。

**为什么提示部分内容载入失败？**

网络中断或页面打开后站点发布了新版，都可能导致某个章节无法载入。关闭提示可以继续查看已加载的内容。刷新会关闭当前报告，本机导入的文件需要重新选择。

**在安卓或电脑上能用吗？**

可在现代浏览器打开示例。真实连接取决于当前浏览器能否加载 MusicKit 和完成授权。

**为什么看到的是另一个年份？**

页面显示 Apple 返回的最新可用年度。旧年份或空榜不会进入本季个人报告计数。部分地区或账号可能还没有当年数据。

**报告统计到哪天？**

首屏和「怎么算的」标出来源与范围。Apple 年榜没有提供截止日，拿到 12 月的月榜也不能据此认定全年完整。再次连接可以重新取榜。本机文件显示报告年内首末两次播放的日期，补齐后可以重新导入。在 Apple 年榜里导入文件时，日期只指本机记录，年榜排名保持原样。有模拟月榜的示例会标出覆盖的月份。个人海报不印数据来源，示例海报标明「示例」。

**歌名、艺人名和专辑名会跟着界面语言切换吗？**

Apple Music 报告和开启在线曲库的本机报告会优先显示 [Apple 提供的对应语言名称](https://developer.apple.com/documentation/applemusicapi/storefronts-and-localization)，包括歌名、艺人名、专辑名、作曲署名和流派名。切换语言后，榜单和海报会一起更新，排名、播放统计和链接不变。Apple 没有提供对应名称时保留原名。离线导入沿用文件里的名称。

**为什么单曲榜会跳过几个名次？**

有时 Apple 返回了排名，却缺少对应的歌曲资料。报告会按歌曲 ID 补查 Apple 曲库，只采用同一 ID 或 Apple 明确给出的唯一对应版本。导入同年的播放记录也能按原 ID 补齐歌曲。榜单保留原排名，只展示能确认的歌曲和统计。

**听歌画像怎么选？**

先看上榜的歌。流派单独排第一且占到一半时，报告会采用对应的版式。流派信息覆盖八成、第一名占到 35% 并领先至少 15 个百分点时，也能看出偏好。新歌占主导的榜单会优先看发行时间，近期流行乐另有判断。细分流派要同时占所属流派的六成和总榜的三成，才会单独写出 K-Pop、后摇等名称。

同一个流派也会有不同的标题。比如，榜上有同一支乐队好几张专辑里的歌，可能会看到「再来点，demo 也行」。如果同一张专辑里有很多歌进了前 50 名，标题可能是「曲序我都能背了」。点「了解更多」能看到具体数字。

唱片页会把短句里提到的歌放到封面上。[爵士示例](https://replay.qnury.es/?demo=jazz)里，《After Five》的两个版本都上了榜，翻面就能看到另一版。保存这一页会保留当前曲目和短句。末页的汇总海报只印标题和流派名，不把歌名和艺人写进标题。

**导入后为什么看不到某些数字？**

前十时长是把这些曲目各放一遍所需的时间。文件缺少曲长时，按该曲的平均播放时长估算，限制在 45 秒到 15 分钟，显示约数。两项都缺时省去合计。听歌画像还需要至少 20 首歌和足够的专辑、发行年及艺人信息。资料不足时保留年度唱片。

播放时长不全时，总时长会留空，并按播放次数选出听得最多的一天。Apple 的逐日表可能会把跳过单独记在播放次数为零的行里。此时只显示表内的跳过总次数。缺少跳过数据时，跳过率会留空。

**听歌偏好和版式怎么定？**

报告看的是前 100 首，每首歌只取第一个具体曲风，合并同类标签后再看哪种最多。如果没有明显的曲风偏好，报告还会看发行年份、专辑和艺人。榜单当年发行的作品占有发行年份歌曲的 35% 以上时，算偏爱新歌。发行至少十年的作品占整个榜单的一半以上时，算偏爱老歌。

「让我想想先放哪首」有三个条件。至少八成歌曲有曲风信息，曲风有六类或更多，最多的一类也只占已标注歌曲的四分之一或更少。

古典音乐沿用节目单版式，新歌、近期流行、说唱、电子、舞曲和金属乐可以看到粗体版，其他榜单用双封面或黑胶版。版式跟着听歌记录变化，计算时不需要用户年龄。报告里的「怎么算的」会列出这份榜单的依据。

**本机文件从哪里来？**

在 [Apple 数据与隐私](https://privacy.apple.com/) 申请 Apple Media Services 数据副本。直接选择包含 Apple Music 播放历史的分卷 ZIP 即可，无需解压。也可以选择内层 `Apple_Media_Services.zip` 或一份播放历史 CSV。首页导入只取 2026 年，已打开的 Apple Music 报告按其实际年份筛选。

只导入一份 CSV 时，优先选 `Apple Music Activity` 文件夹里的 `Apple Music - Play History Daily Tracks.csv`。它按天统计每首歌的播放次数和时长。下载了多份 ZIP 时，可以解压后搜索 `Play History Daily Tracks`。找不到这张表时，也可以导入下表中的其他播放记录。只有资料库、购买记录或视频播放记录的文件不能生成听歌报告。

浏览器优先检查 Apple 媒体服务分卷和播放历史表，也会识别本地化的服务名称和音乐文件夹。外层 ZIP 里有多个名称不明的 ZIP 时，若常规查找没有结果，会在本机检查最多 8 个内层 ZIP 的目录，这些 ZIP 解压出来的总大小上限为 64 MiB。只有一份包含可识别的播放历史表时才会自动选用。遇到多份候选、超过检查上限或嵌套超过两层，请先解压外层 ZIP 再选文件。

「导入播放历史」里的图解标出申请入口、Apple 媒体服务选项和提交按钮，截图来自 [Apple 公开说明](https://www.apple.com/legal/dma/NCS-March-2026.pdf#page=215)和 [OnRepeat 的 Apple 导出指南](https://onrepeatstats.com/guides/apple-music-listening-history)。图片随网站提供，界面文字会随 Apple 账户的语言变化。

申请后可以点「已申请？7 天后提醒我」。打开下载的 `.ics` 文件，在日历中确认添加。日程安排在点击七天后的当地时间上午 10 点。网站不读取日历，也看不到 Apple 的准备进度，实际可下载时间以 Apple 的通知为准。

| 文件 | 报告怎么算 |
| --- | --- |
| `Apple Music - Play History Daily Tracks.csv` | 优先按表内日期和正整数播放次数统计。同一天的同一首歌可能合在一行，播放时长已是该行的合计。 |
| `Apple Music Play Activity.csv` | 按开始日期（UTC）统计时长大于零的 `PLAY_END` 事件。暂停、切歌也可能结束一次事件。播放开始和歌词展示不计入。 |
| `Apple Music - Track Play History.csv` | 按最后播放时间（UTC）读取曲目记录。同一曲名、同一毫秒只计一次。文件不提供收听时长。 |
| `Apple Music - Recently Played Tracks.csv` | 只包含最近播放的曲目。每行的合计次数和时长归到最后播放日（UTC）。 |

同一 ZIP 有多张表时，按上表顺序选取有报告年份记录的来源。逐日表有数据时，只有同一目录里带有效曲目 ID、次数和时长均大于零、首次和末次播放都在逐日表截止日之后同一天的最近播放记录，才会补入统计。同一编号的重复记录只算一次，有冲突就跳过。「怎么算的」与「管理本机记录」显示逐日表截止日、补充次数，以及播放明细的收听天数和最长连续天数。

播放明细不与逐日表累加。单独导入播放明细时，一首歌可能分成多次事件，计数会和逐日表不同。没有记录的日期也可能是数据缺失。同一日期与歌名只有一首歌、播放明细累计毫秒数与逐日表完全一致时，用明细补充专辑名和实际曲长。艺人、版本或曲长冲突的记录跳过。

在逐日表及补充记录未覆盖的日期，浏览器会比对同一目录的播放明细和曲目播放历史。只追加自然播完、曲名和结束时间精确匹配到毫秒、有艺人、专辑和实际曲长，且尚未出现在统计中的歌曲。它们没有年度次数，只进入「全部」，不增加播放次数、分钟数和收听天数。

用 ZIP 生成本机榜单时，如果逐日表旁有 `Apple Music Library Tracks.json` 或它的 ZIP，浏览器会按 Apple Music 曲目 ID 补充专辑、流派、作曲人、古典作品、发行日期和曲长。资料库里的历史累计次数不参与年度排名。

**导入和连接 Apple Music 可以一起用吗？**

可以先连接再导入，也可以先导入后连接。同一年度的两份数据自动合并。刷新后，如果开启在线曲库且浏览器仍有有效的 Apple Music 会话，导入时会自动获取同年 Replay，无需再次授权。连接失败、会话过期或年榜年份不符时，保留文件报告。Apple Replay 提供官方排名、月榜、往年对比、近期播放、喜欢标记和资料库状态。保留官方排名，按文件中的播放次数和时长追加其余歌曲。Apple 缺少的月份或单项由文件补齐。播放次数、分钟数和收听天数只取文件内的记录。

「管理本机记录」显示两份数据共有的歌曲数。优先使用相同的曲目 ID，其次使用 Apple 标明的唯一对应版本。缺少 ID 时按唯一的歌名和艺人组合匹配，缺少艺人时还须专辑相同、实测曲长相差不超过 2 秒。清除导入恢复 Apple 原榜，断开连接保留导入记录。

**图表统计哪些歌？**

音乐年龄、新旧歌、作曲人和流派默认使用报告年度的全部歌曲。导入后可以选择全部、2+、3+、5+ 或 10+，数字是文件中的最低播放次数或记录数。没有次数的 Apple 独有歌曲只出现在「全部」。点曲目数可以按歌名、艺人、专辑、名次或本页的资料搜索。缺少元数据的歌仍保留在明细里。音乐年龄、代表曲和作品跨度随筛选同步到海报。

**封面和曲目信息从哪里来？**

开启在线曲库时，浏览器直接向 [Apple 目录](https://developer.apple.com/documentation/applemusicapi/get-multiple-catalog-songs-by-id) 查询报告年内所有歌曲的公开 ID，无需登录 Apple Music。ID 去重、排序后每批最多 300 个，同时最多 4 批。不发送文件、播放次数、日期、排名或用户令牌。逐日表使用 Track Identifier，最近播放表也可使用 Track Reference。优先查文件所在商店，缺失项再查美国商店、[唯一对应版本](https://developer.apple.com/documentation/applemusicapi/get-equivalent-ids-for-the-albums-3ce20)和[音乐视频](https://developer.apple.com/documentation/applemusicapi/get-multiple-catalog-music-videos-by-id)。仍缺失的 ID 会在美国和日本商店补查对应版本，跳过已查商店。可以在选文件前关闭查询。

显示其他语言的名称时，浏览器按公开 ID 和资源类型分批查询，每批最多 300 首歌曲、[25 位艺人](https://developer.apple.com/documentation/applemusicapi/get-multiple-catalog-artists)或 [100 张专辑](https://developer.apple.com/documentation/applemusicapi/get-multiple-catalog-albums)。如果原商店不支持界面语言，会在支持该语言的商店查询同一 ID。查询只用公开曲库资料，不发送用户令牌或播放记录。

按歌名补查默认关闭，可在首次选择文件前勾选，或导入后在「管理本机记录」里单独启动。仅将缺少封面的曲名及艺人或专辑名直接发给 Apple。歌名和艺人都包含汉字时，未匹配的歌曲会补查日本或台湾商店。

浏览器在本机核对候选录音。至少两首不同的歌都能通过 ID 和曲名核实同一组艺人译名时，才会在专辑和曲长也相符的情况下采用该译名。搜索结果里有同一编号、同名的专辑但没有目标曲目时，会再核对 Apple 返回的专辑曲目表。多个版本优先采用能根据实际曲长精确区分的录音。若录音编码、曲长、艺人、专辑、发行日期和内容分级都相同，采用首个结果，封面可能属于同一录音的其他发行版本。只能确认专辑编号和专辑名时，仅使用该专辑的封面。封面覆盖只计算 Apple 提供的图片，资料覆盖要求同时有艺人、专辑、流派、发行年份和真实曲长，估算时长不计入。

## 本地开发

Node.js 22，pnpm 10。普通示例和文件导入无需开发者凭据。

```sh
pnpm install --frozen-lockfile
pnpm run dev
```

本机可打开[示例报告](http://127.0.0.1:5173/?demo=crate)或[导入播放历史](http://127.0.0.1:5173/#import)。

真实授权联调时，复制 `.env.example` 到 `.env.local`，替换公开标识和 1Password 引用。私钥不要放进 `VITE_*` 或提交到仓库。

```sh
op run --env-file=.env.local -- pnpm run token-server
```

另一个终端启动前端。Vite 把 `/token` 和 `/artwork-proxy` 代理到 `127.0.0.1:8787`。

```sh
VITE_ENABLE_LIVE_MUSICKIT=true pnpm run dev
```

浏览器只读访问 `/v1/me/music-summaries` 获取可用的年度及月度榜单，按需请求曲目与专辑目录、喜欢状态、资料库关联、近期播放、重度轮播和最近添加。补充接口不可用时，相应内容会省略。联调脚本 `op run --env-file=.env.local -- pnpm run day0` 支持另行注入 `APPLE_MUSIC_USER_TOKEN` 做用户级验证。

```sh
pnpm run check
pnpm test
pnpm run build
pnpm run test:worker
```

### 公开页面与搜索收录

Vite 按[页面清单](src/guides/pages.ts)生成静态 HTML、`robots.txt` 和 `sitemap.xml`。每个语言版本用 canonical 标明自己的网址，用 hreflang 指向其他语言版本。站点地图只列正式域名的首页、指南和工具。两个计算器在浏览器内运行，不读取 Apple 账户，也不发送输入值。

1. 运行 `pnpm run build` 和 `pnpm run package:edgeone`，再运行 `pnpm exec playwright test tests/motion/discovery.spec.ts`。无论是否启用 JavaScript，首页都不链接到指南或工具。测试从 `/guides/` 进入，逐页核对语言链接和站点地图，再检查导入入口和计算器。
2. 发布后，生产工作流运行 `node scripts/verify-replay.mjs`，对比正式站与本次构建的抓取文件及各页 HTML。确认 [robots.txt](https://replay.qnury.es/robots.txt) 和 [sitemap.xml](https://replay.qnury.es/sitemap.xml) 返回 200。
3. 首次发布后，在 Google Search Console 选择覆盖正式域名的已验证资源。通过[站点地图报告](https://support.google.com/webmasters/answer/7451001?hl=zh-Hans)提交 `https://replay.qnury.es/sitemap.xml`。若控制台已填好网址前缀，只填 `sitemap.xml`。后续沿用同一地址，查看最近读取时间和处理错误。
4. 用[网址检查](https://support.google.com/webmasters/answer/9012289?hl=zh-Hans)对首页、指南和工具各抽查一个网址，测试实际网址并按需请求编入索引。站点地图处理成功只代表 Google 读到了清单。实际收录和所选规范网址以索引报告为准。

### 浏览器回归检查

本地和 CI 使用同一套无头 Chromium、WebKit 测试。首次运行时安装浏览器，之后每次先构建再测试。

```sh
pnpm exec playwright install --only-shell chromium webkit
VITE_ENABLE_LIVE_MUSICKIT=true VITE_TOKEN_ENDPOINT=/token VITE_ENABLE_COUNTERS=true pnpm run build
pnpm run test:motion
```

测试使用示例报告和模拟授权数据，拦截外部请求。统计用例只用本地构建文件模拟生产域名，校验隐私开关、连接记录、保存和分享结果，不向线上项目发事件。

- 列表开合逐帧记录面板高度、标题可见性、相邻内容的位置和玻璃边缘。收起、中途反向、窗口变宽和开启减弱动态效果都要保持布局连续。
- 标签栏在支持 WebGL 的渲染线程中对比按住前后的截图。扣除整个控件的伸展后，只有按住的文字应该放大。测试还会模拟渲染线程无法创建 WebGL 上下文时的操作。
- 逐页检查翻页、手势中断、播放器、图表和海报切换。移动端检查抽屉拖动，桌面端检查弹层切换和键盘焦点。

[CI](.github/workflows/ci.yml) 在 PR、`main` 更新和手动运行时并行检查 Chromium 和 WebKit。其他分支的推送只跑类型检查、单元测试、构建和 Worker 验证。失败时可在本地 `test-results/` 或 CI 的 `motion-failures-chromium` 和 `motion-failures-webkit` 查看截图和采样记录。Linux WebKit 使用 1 倍像素密度。真机刷新率需要单独测量。

同仓库 PR 的[预览部署](.github/workflows/preview.yml)和 `main` 的生产部署都独立于 CI。构建完成后直接上传，部署后验证站点和令牌接口。CI 失败会单独显示，不会阻止部署或回滚已发布的版本。

[生产工作流](.github/workflows/deploy.yml) 在 `main` 更新或手动运行时构建。部署需在 GitHub Actions 中配置 `CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID` 和 Worker 的 `MUSICKIT_PRIVATE_KEY`。自行部署还需替换域名、来源白名单、签名标识、[站点常量](src/lib/season.ts) 与页面元数据。

### EdgeOne 部署

对外只用 `replay.qnury.es`。EdgeOne Pages 在境外区域托管静态文件，`/token`、`/artwork-proxy`、`/c` 和 `/26` 由边缘函数转到固定的 Cloudflare Worker。私钥和 PostHog 项目令牌只保存在 Worker 侧。浏览器直接向 Apple 请求个人播放数据。正式域名由 DNS 管理，Wrangler 不再注册自定义域名。

在生产构建后运行 `pnpm run package:edgeone`，上传 `dist-edgeone` 到直传项目 `replay-eo`。[渠道表](src/lib/short-links.ts)同时生成 EdgeOne 的首页重写规则和 Worker 静态资源的 `_redirects`。GitHub Actions 使用 `EDGEONE_PAGES_API_TOKEN` 发布，未配置时跳过 EdgeOne 上传。工作流会对比正式站与本次构建的首页、渠道入口和指南，避免把旧版本记为发布成功。

正式站还保留最近 24 个旧版本的带哈希脚本、样式、字体和图片。已打开的页面可以在新版发布后继续加载章节、生成海报。入口 HTML 和边缘函数只用当前版本。

生产部署通过 GitHub Actions 缓存复用旧文件。缓存为空时，工作流优先重建已成功部署且出现在当前提交历史中的版本。`main` 发布时会沿第一父提交历史补齐缺少的记录并更新缓存。其他分支手动发布到正式站时只复用缓存。预览部署不读取或更新这份缓存。

在正式切换前可将 `EDGEONE_STAGING_WORKER` 设置为同仓库的 Worker PR 预览地址再打包。该地址只用于测试域名 `replay-eo.qnury.es`，主站始终连接正式 Worker。用 `node scripts/verify-replay.mjs https://replay-eo.qnury.es` 核对入口文件、开发者令牌、跨域拒绝、统计和海报跳转。真实用户授权回调需要单独验证。

## 许可与归属

[MIT](LICENSE)。独立项目，与 Apple 无关。Apple and Apple Music are trademarks of Apple Inc., registered in the U.S. and other countries.
