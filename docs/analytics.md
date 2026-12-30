# 可选统计

浏览器只请求同源的 `/c`。EdgeOne 转发到固定的 Worker 地址，保留隐私开关、设备标识所需的 User-Agent 和受限的来源信息。Cloudflare Worker 校验字段后在后台调用 [PostHog Capture API v1](https://posthog.com/docs/api/capture-v1)。统计由本站代码按白名单采集，没有第三方前端分析 SDK、PostHog 用户档案或会话回放。报告、授权、文件导入、保存和分享都不等待统计服务。

## 配置与停用

1. 在 PostHog 创建独立项目，取项目的 **Project token**（`phc_` 开头）。不用个人 API key、项目管理密钥或浏览器里的 `VITE_*` 密钥。
2. 在 GitHub 仓库的 Settings → Secrets and variables → Actions 配置下一表的两项。EU 项目先填区域，避免走默认的 US 地址。
3. 统计代码进入 `main` 后，运行 Actions → Deploy → Run workflow，或等下一次 `main` 部署。设置仓库变量本身不会重新构建。
4. 生产站打开 [示例](https://replay.qnury.es/?demo=crate)，在 Network 里检查 `POST /c` 和 PostHog 的 Activity。应各出现一次 `page_view`、`$pageview` 和 `demo_start`。前两个代表同一次浏览。翻到示例末页应有 `demo_end`，保存示例不增加个人报告或导出次数。检查 `/26` 跳转可用 `curl -I https://replay.qnury.es/26`，HEAD 不记回流。
5. 关闭时删除 GitHub 中的 `POSTHOG_PROJECT_TOKEN` 并重新部署。新构建不发送请求，Worker 同时将区域设为 `off`，旧页面即使发来请求也不转发。要彻底撤销令牌，还应删除 Worker 的同名 secret 并在 PostHog 中轮换该 token。

| 位置 | 名称 | 值 |
| --- | --- | --- |
| Actions secret | `POSTHOG_PROJECT_TOKEN` | 仅用于事件写入。留空即关闭 |
| Actions variable | `POSTHOG_REGION` | `us`（工作流默认）或 `eu`，必须与项目所在区域一致 |

[部署工作流](../.github/workflows/deploy.yml) 只把布尔值 `VITE_ENABLE_COUNTERS` 提供给 Vite。令牌由 [Wrangler 的 secrets 文件](https://developers.cloudflare.com/workers/wrangler/commands/workers/) 随 Worker 部署，临时文件在步骤退出时清除。启用时目标为 `https://us.i.posthog.com` 或 `https://eu.i.posthog.com`。本地与预览域名不采集。自行部署需把客户端和 Worker 的生产地址同时改成自己的域名。

### 部署标记

生产项目由 [posthog.json](../posthog.json) 指定，当前为 US Cloud 的 `831593`。在 PostHog 为 `Qnurye/replay-remastered` 配置 [GitHub Actions 可信工作负载](https://posthog.com/docs/workload-identity/github-actions)，事件限定为 `push`，分支限定为 `refs/heads/main`，工作流限定为 `Qnurye/am-rereplayed/.github/workflows/deploy.yml@refs/heads/main`。服务账号只需 `annotation:write`，该权限也支持查询已有标记。

仅在实际部署且生产端点验证通过后，独立的 `annotate-production` 任务才会使用 `contents: read` 和 `id-token: write`。脚本用 GitHub OIDC 身份[交换短期授权](https://posthog.com/docs/workload-identity/token-exchange)，按 Actions 运行链接查询已有标记，然后通过 [Annotations API](https://posthog.com/docs/api/annotations) 记录项目级标记，包含验证通过的 UTC 时间、短 SHA 和运行链接。同一 run 重新执行时跳过已有标记。手动运行、预览和仅验证构建均跳过。标记失败会在 Actions 中提示，不会回滚站点。

部署标记独立于访客统计开关。首次推送后，核对 Actions 任务输出和 PostHog 趋势图中的 `Replay production` 标记。无需为此配置个人 API key。

## 访客、会话和设备

**统计访客时，筛选 `event = 'page_view'` 且 `properties.visitor_scope = 'browser'`，按 `distinct_id` 去重。** 只用 `page_view` 统计页面浏览次数（PV）。每次首页、示例直达或海报回流首次挂载都记一次。不要将首页次数和示例次数相加。

| 范围 | 如何识别 | 如何计数 |
| --- | --- | --- |
| `browser` | 本站在 `localStorage` 保存随机 UUIDv4，与 Apple 账号和授权无关。从生成起最多复用 30 天，到期后下一次操作换号 | 同一网站、同一浏览器配置内近似去重。清除存储、切换浏览器、跨设备或过期会分别计算 |
| `page` | 存储不可用时只在页面内复用 | 计入 PV，单列为 `transient_views`，不纳入跨页面访客数 |
| `redirect` | 服务器收到海报短链请求时没有浏览器编号 | 只计短链请求，实际打开看 `page_view.entry = 'poster'` |
| `legacy` 或无字段 | 旧页面或更新前的事件使用一次性标识 | 可统计次数，不能还原历史访客数 |

每条事件都有独立的 `uuid`。同一浏览器的操作和故障共用 `distinct_id` 和 `$session_id`。会话使用 UUIDv7，30 分钟没有事件、满 24 小时或更换访客编号后重新生成。浏览器还会随编号保存首次和最近已知的来源标签，Worker 不重复写入访客编号属性。计算精确时间段内的总访客时直接对整个时间段去重，不能累加每天或各渠道的访客数。

- 在 Trends 中选择 `page_view`、`visitor_scope = browser`、Unique users，用 `$device_type` 拆分。可继续按 `$browser`、`$os` 和 `in_app_browser` 分析操作失败。
- `$device_type` 为 `Mobile`、`Tablet`、`Desktop` 或 `Unknown`。Worker 从请求头判断设备、系统、浏览器和内置浏览器。针对桌面模式 iPad，浏览器只额外传一个平板提示。识别结果是估计值，不采集设备型号、浏览器版本、触点数或屏幕尺寸。
- EdgeOne 转发请求时，`country`、`region` 和 `city` 来自 [EdgeOne 地理信息](https://edgeone.ai/document/63634)，不记录转发节点的位置。直接访问 Worker 时，`country`、`region`、`city` 和 `timezone` 来自 [Cloudflare 请求属性](https://developers.cloudflare.com/workers/runtime-apis/request/#incomingrequestcfproperties)。它们描述网络出口，可能受代理影响。国家或地区未知记为 `XX`，缺失的省州、城市和时区不填。无需设备定位权限。
- `locale` 是七种界面语言之一，短链请求则从请求的首选语言推断。构建版本 `build` 取 GitHub Actions 的 12 位短 SHA。

## 原生报表

[PostHog 初始看板](https://us.posthog.com/project/831593/dashboard/2533242)和 Web Analytics 用 `$pageview`，现有转化看板沿用 `page_view`。Worker 将一次浏览转换成这两个事件，各自拥有独立事件编号，沿用同一访客、会话和页面编号。**只选其中一个事件统计 PV。** 未上线前的历史浏览仍在[访客与转化](https://us.posthog.com/project/831593/dashboard/2533919)，没有补发历史事件。

- 页面只在挂载时计一次。翻章、重看、弹层和授权切换记录为站内行为。路径分析用 `screen_view` 和 `screen_navigation`。页面的 `$pathname` 固定为 `/`，`$current_url` 由生产域名和公开示例代号重建。例如 `https://replay.qnury.es/?demo=crate`。不会复制浏览器地址、查询串或片段。
- `$host` 为生产域名。来源匹配公开白名单时，`$referring_domain` 和 `$referrer` 只保留已知域和由它生成的根地址。直接访问标为 `$direct`。已知国家或地区同时写入 `$geoip_country_code`。
- `page_id`、交互的 `page_instance`、`$pageview_id` 与 `$window_id` 在本次页面挂载中相同。首次收到 `pagehide` 或应用卸载时发送一次 `$pageleave`，通过 `$prev_pageview_id` 关联。总时长 `$prev_pageview_duration` 以秒计，`visible_ms` 只计标签页可见时长。页面隐藏期间暂停可见计时，短暂失焦不触发退出。强制关闭可能没有离开事件。
- `$web_vitals` 只包含浏览器能提供的测量值。使用 [web-vitals](https://github.com/GoogleChrome/web-vitals) 采集 FCP、LCP、INP、TTFB（毫秒）和 CLS（无单位）。例如 `$web_vitals_LCP_value`。首个数值到达 5 秒后或隐藏时发送该组数值，同一页面可能分批上报。未测量的指标不记零，不收集性能条目、元素、资源地址或选择器。
- `$autocapture` 从受信任的控件点击和非拖动、未取消的标签操作生成。只用批准的名称、控件种类和同级位置构造 `$elements_chain`。无 DOM 扫描、文本、链接地址、类名或元素 ID。分析点击数时只用一套事件，保留原始 `ui_action` 和 `tab_interaction` 供业务查询。

## 推广链接

### 渠道短链接

每个平台固定用一条链接。所有入口直接返回首页，浏览器保留短路径。末尾加 `/` 也能打开。

| 分发平台 | 发布地址 | `link_channel` |
| --- | --- | --- |
| X | `https://replay.qnury.es/x` | `x` |
| Threads | `https://replay.qnury.es/am` | `threads` |
| 即刻 | `https://replay.qnury.es/j` | `jike` |
| Bonjour | `https://replay.qnury.es/b` | `bonjour` |
| V2EX | `https://replay.qnury.es/v` | `v2ex` |
| 微信 | `https://replay.qnury.es/w` | `wechat` |
| 少数派 | `https://replay.qnury.es/s` | `sspai` |
| 小众软件 | `https://replay.qnury.es/a` | `appinn` |

从 App 内复制链接、手动复制或导出海报时，只保留[渠道表](../src/lib/short-links.ts)里的短路径，去掉末尾斜杠、查询参数和片段。下一位读者用这个地址生成的海报继续沿用它。即使关闭统计，这条规则也生效。单独打开首页会恢复默认海报地址 `/26`。

浏览器在当前页面的事件中发送 `link_code`，Worker 据此生成 `link_channel`。平台转发不会改变分发渠道。例如在微信内打开 `/am`，若只有内置浏览器提示，记录 `link_code=am`、`link_channel=threads`、`ref=wechat`、`ref_method=in-app`。复制到 Safari 直接打开，仍保留 `am`，没有其他来源线索时记为 `ref=direct`。短路径不会覆盖首次或最近来源。

[渠道与推广活动](https://us.posthog.com/project/831593/insights/ymdBBQgC)按短链分发渠道归因，没有短链时沿用本次来源 `ref`。表中按渠道、短链、活动和素材分行，排除 `utm_content=smoke`。例如直接打开 `/b` 仍计入 Bonjour。通过 `threads.com` 打开普通首页与打开 `/am` 分列两行，便于比较。

`source_detail` 按浏览量列出每种来源及次数。带有有效 `utm_source` 或 `ref` 参数时会同时显示已识别的来源域名。`direct` 表示没有识别出外部来源。访客在每行内按浏览器去重，同一浏览器访问多条链接时会在多行出现。

[渠道短链接查询](posthog/gtm/short-links.sql)按分发渠道比较个人报告转化和导出。同一地址可出现在原帖、转发和多代海报里，无法据此确定转发次数、分享者或哪张海报带来了访问。

### 推广参数

例如小红书首发的示例链接可用 `https://replay.qnury.es/?demo=crate&utm_source=xhs&utm_campaign=launch26&utm_medium=social&utm_content=post`。参数值不区分大小写，每个参数只接受单个白名单值，重复项和未知值会被忽略。当前页面内沿用打开时的归因。

| 参数 | 可选值 |
| --- | --- |
| `utm_source` | `v2ex`、`jike`、`x`、`hn`、`github`、`sspai`、`wechat`、`xhs`、`weibo`、`reddit`、`producthunt`、`telegram`，以及[渠道列表](../src/lib/metric-fields.ts)中的搜索引擎、内容社区和社交平台 |
| `utm_campaign` | `launch`、`launch26`、`replay-2026`、`followup`、`demo`、`poster`、`share` |
| `utm_medium` | `social`、`community`、`referral`、`email`、`qr`、`share`、`organic`、`paid` |
| `utm_content` | `home`、`post`、`reply`、`bio`、`crate`、`classical`、`singles`、`poster`、`link`、`a`、`b`、`smoke`（验收专用） |

`ref` 按海报标记、有效 `utm_source`、有效 `?ref=`、已知来源域、内置浏览器提示的顺序判定。无任何提示时，无来源记为 `direct`，未识别来源记为 `other`。`ref_method` 分别为 `poster`、`utm`、`link`、`referrer`、`in-app`、`direct` 或 `other`。例如 `rednote` 和 `xiaohongshu` 统一为 `xhs`。内置浏览器是推断，不能证明流量来自该平台的具体帖子。外投时应带上已知推广标签。匹配域名边界后只保留[已批准的域名](../src/lib/attribution.ts)，不会记录未知站点或私人子域。

`first_ref` 是本浏览器开始记录时看到的来源，可能为直接访问。`last_ref` 是最近一次识别到的渠道，直接和未知来源不会覆盖它。推广标签会按 `first_utm_*`、`last_utm_*` 随对应来源保存。原有访客从版本更新后的首次打开开始记录，最长随访客编号保留 30 天。禁用存储时只在当前页面内使用。

`/26` 返回不可缓存的 302。统计开启时，首页用固定片段 `#26` 标记海报回流并立即移除，刷新后不保留。跳转只允许带上已批准的活动、媒介和素材，海报来源优先。这个短链与分享者、原图和具体分享操作都无关联。统计关闭时直接跳到首页。

## 事件和漏斗

| 事件 | 定义 |
| --- | --- |
| `page_view` | 每次页面挂载一次。`entry` 为 `home`、`demo` 或 `poster`，示例开始加载前就计数 |
| `landing_view` | 首次打开普通首页（含海报回流），直接打开示例或应用内返回首页不计 |
| `demo_start` / `demo_end` | 成功打开示例 / 该示例首次到达海报页。示例版本 `demo_variant` 取[公开示例代号](../src/lib/season.ts) |
| `chapter_view` | 每份示例或当年非空报告首次显示该章。只记录章序号 `chapter` 和来源 `source`，不记录内容。预加载和重复查看不计 |
| `connect_click` / `connect_result` | 主动连接和最终结果。复用授权和手动重试计入，预热和内部自动重试不增加点击。从示例直接连接时带示例版本 |
| `connect_progress` | 同一连接尝试的阶段变更、等待满 15 秒、焦点变化、前后台和离开信号 |
| `import_start` / `import_success` / `import_error` | 选择文件 / 读入完成 / 失败。取消或被取代的操作没有完成事件 |
| `report_ready` / `report_end` | 当年非空个人报告进入展示页 / 首次到达海报页。少于十首也计入。旧年份、空榜和示例不计入个人报告和海报操作 |
| `poster_flip` | 每份报告第一次主动切到 B 面 |
| `poster_intent` / `poster_result` | 每次操作用随机 `export_id` 配对。按 `intent` 区分保存和分享，`surface` 区分章节、末页和预览。结果为 `web-share`、`download`、`preview`、`cancelled` 或 `failed` |
| `poster_save` / `poster_share` | 发起 PNG 或 MP4 下载（含降级下载） / 主动分享且系统文件分享正常返回。手机「保存」借用系统分享时只记保存意图和系统返回，不增加 `poster_share` |
| `poster_export_error` | 海报或视频渲染、编码失败记为 `render`，下载、分享失败分别记为 `download`、`share` |
| `poster_visit` | 默认海报地址 `/26` 的 GET 请求，排除 HEAD 和明确标记的预取。可能包含预览机器人。渠道短链接只按常规页面计数 |
| `api_error` | Apple Music 返回 401、403、429 或 5xx。同一次主动连接内，按接口组和状态码去重 |
| `$exception` | 经筛选的前端技术故障 |

旧版 `poster_share` 只说明系统面板正常返回，可能来自保存。渠道表把缺少 `page_id` 的旧记录列为 `legacy_panel_returns`。新记录按 `poster_intent` 计算意图，按 `poster_result` 计算结果。唱片架、新歌与旧歌、听歌画像只在点保存或分享时记录意图，打开下载抽屉和长按预览不计入。系统接口返回、下载发起和长按预览均不能证实文件已保存或对外发布。示例、空榜和过期报告沿用原有的个人转化过滤规则。

在 Funnels 中按顺序设置以下事件，筛选 `visitor_scope = browser`。需要同一会话时将 `$session_id` 设为保持不变的属性。直接跳到海报页也会记到达，逐章阅读请看[章节统计](posthog/chapters.sql)。

- 示例转连接用 `demo_start → connect_click → connect_result`，最后一步筛选 `result = success`，按 `demo_variant` 分组。`demo_end` 单独衡量示例末页到达。
- 从连接到海报用 `connect_click → report_ready → report_end`，后两步筛选 `source = apple-music`。下载与分享可分别作为后续步骤。
- 文件导入用 `import_start → import_success`，按 `import_mode` 区分独立生成 `standalone` 和补充当前报告 `enrich`。后者不重复触发 `report_ready`。

### GTM 交互实验

[独立交互看板](https://us.posthog.com/project/831593/dashboard/2533974)按最近 7 天展示，日期选择器会更新所有卡片。[查询说明和 SQL](posthog/gtm/README.md)列出各项的分母和例子。示例使用示例数据的画像，不代表访客本人的听歌偏好。线上验收使用 `utm_campaign=demo&utm_content=smoke`，看板单列为「验收」，分析实验流量时可排除。旧日报继续沿用原有口径。

| 事件 | 定义 |
| --- | --- |
| `report_exposure` | 进入一份报告时记录实际提供的章节 `available_screens`。报告的来源、画像、年份类型、历史补充状态或章节清单改变时另起版本 |
| `screen_view` | 进入首页、加载、空榜、错误页、某一章或弹层。预加载不计，离开后重进算新访次。切回前台或关闭弹层沿用原访次 |
| `screen_dwell` | `visible_ms` 为前台可见时间，`active_ms` 为其中的活跃时间。每条都是增量，`end_reason` 标记离开、弹层、隐藏、空闲、检查点或卸载 |
| `screen_navigation` | 用户发起的有效章节跳转，记录目标和滑动、边缘轻点、翻页按钮（`button`）、键盘或重看。上一页和下一页的点击分别记为 `ui_action` 的 `slide-prev` 和 `slide-next`。跳转意图与实际抵达分别计数 |
| `ui_action` | 按钮、外链、展开项和文件选择入口的触发。优先使用固定控件名。未标记的按钮、链接、摘要和支持的 ARIA 控件记作 `unmarked`，只附控件类型和同级序号（上限 99）。无指针点击归为 `keyboard` |
| `feature_reveal` | 首页翻页提示 `swipe-hint`（下一页按钮向右弹动，减少动态效果时不播放也不计）、专辑曲目列表 `album-tracks` 和年份大封面 `year-preview` 进入视口，或用户第一次把对比唱片切到右侧 `comparison-change`。每次进入对应章节最多记一次，开场自动露出右侧不计。只传预设的 `feature` 名，不传曲名、封面或选择的年份 |
| `tab_exposure` | 音乐年龄、作曲人、分享海报的分段控件进入视口或首次实际操作。每访次最多一次 |
| `tab_interaction` | 每次轻点、拖动或键盘操作的起止选项、结果、间隔、本访次累计有效切换次数 `switch_no` 和快速切回标记 `backtrack`。自动演示不计 |
| `gesture` | 受信任的主指针操作，按下至释放或取消记一次。包含指针类型、目标类别、持续时间、粗网格路径、路径长度、转向次数、禁用状态与连续点击标记 |

匿名访客和会话沿用已有编号。`page_instance` 是每次页面加载在内存里新建的随机编号。`report_no` 和 `view_no` 分别在同一页面内区分报告版本和页面访次。报告场景附带 `source`、`listener_type`、`content_variant`、`report_kind`、`has_history` 和章节位置。`listener_type` 保留原有的统计分组，样本不足时为 `unclassified`。个人报告不会发送画像标题、具体曲风或判断依据。弹层用 `parent_screen` 关联底层页面。不要把画像类别当成用户标识。

离开前台、窗口失焦、打开弹层或离开页面时暂停原页面。返回后重新计时。连续 30 秒没有操作后活跃时间停止累加，下次操作才恢复。阅读、长时间听歌时可能低估活跃时长。前台计时按最长约 30 秒切片，切到后台时立即尝试发送。浏览器强制退出可能丢失尾段。查询先按 `page_instance` 和 `view_no` 合并片段，缺失计时的访问不按零秒处理。

`seq` 为页面内递增序号，`elapsed_ms` 为从页面启动到事件发生的相对毫秒。`interval_ms` 为同一前台片段内两次同类操作结束之间的间隔，首次省略，上限 60000 毫秒。浏览器最多约 1.2 秒或 8 条合批，隐藏时强制清空待发送队列。Worker 逐条生成独立事件，以发送时间减去批内延迟作为事件时间，最多回拨 10 秒。跨请求有乱序可能，还原操作以序号为准。不要将传输信封 `interaction_batch` 当作 PostHog 事件。

`path_grid` 的每一点为 `[横格, 纵格, 手势内毫秒]`。视口左上是 `[0, 0]`，右下是 `[15, 23]`。移动中最多每 50 毫秒采样一次，仅保留跨格变化及端点，最多 20 点，时间按 50 毫秒取整并封顶 60 秒。长路径会稀疏化，`distance_cells` 和 `direction_changes` 按稀疏化之前的采样累计。横纵两轴独立计算距离和反向次数。浏览器接管系统滚动等操作时会取消指针，轨迹只到最后一个有效采样。没有悬停、原始像素坐标、屏幕尺寸、按键值、页面文本、DOM 录像或截图。输入框、选择框、可编辑区域和私有区域不采集。控件与枚举见[允许字段](../src/lib/interaction-fields.ts)，校验见[事件定义](../src/lib/interaction-schema.ts)。

### 排查连接与导入

用 `attempt_id` 关联一次连接的点击、进度、接口错误和最终结果。恢复连接的 `trigger = resume`，不会增加点击。阶段依次可能为 `opening`、`auth`、`fetch`、`render`，重试时会重复。每阶段等待满 15 秒发一次 `pending`，前后台和焦点变化每次连接最多 16 条。离开页面会记录 `pagehide`。没有最终结果时，只能判断已收到的最后阶段与信号，不能当成授权失败或用户取消。

`connect_result.result` 取 `success`（当年非空报告）、`empty`、`outdated-year`、`auth-cancelled`、`popup-blocked`、`auth-unavailable`、`no-developer-token`、`network` 或 `load-error`。`auth_method` 标记复用授权 `restored`、交互授权 `interactive` 或重新授权 `reauth`。`authorized` 表示最后一次授权步骤是否取得会话。重新授权后的接口拉取结果见 `retry_result`。

内置浏览器的引导页记为 `browser-guide`。打开引导、复制链接（`copy-link`）或关闭引导都不会触发 `connect_click`。选择「在这里连接」（`connect-here`）才开始尝试。复制的链接只包含本站首页地址，换浏览器后不会关联两端的访客标识。

按版本比较时，筛选同一浏览器、系统和等长时间窗，以窗口内每个浏览器的第一次 `connect_click` 为起点，分别计算首次尝试的 `authorized = true`、30 分钟内任一次取得会话、30 分钟内生成当年报告。保留未见结果的浏览器作为分母并单列。排除验收流量，预留完整的 30 分钟观察期。

| 连接结果字段 | 记录条件 |
| --- | --- |
| `auth_prompt` | 用户点击登录操作（`connect-continue`）。`activation` 表示准备就绪时点击激活已过期，`stalled` 表示未捕获登录窗口时再次调用授权，`focus` 表示请求聚焦已打开的登录页，`reload` 表示用户返回本站后点击「重新加载登录页」。均沿用原连接的 `attempt_id`。 |
| `auth_status_source` | `event` 表示从状态事件本身读到该值，`snapshot` 表示从 SDK 当前状态属性读取。没有有效状态时留空。 |
| `auth_recovery` | 从 MusicKit 已确认的会话中取得凭证。`confirmed` 表示授权回调还在等待，`late` 表示收到模糊失败或空结果后在两秒内取得确认。 |
| `auth_token_retry` | 本站开发者令牌请求超时或遇到网络故障，在线时自动重试一次。重试时才记录 `true`。 |

在[连接、接口、导入与前端异常](https://us.posthog.com/project/831593/insights/YtxNL7Yo)里筛选 `signal = connect_result`，按 `auth_stage` 和 `auth_reason` 查看授权失败的分布。[查询](posthog/errors.sql)保留看板的日期筛选。旧版本和非授权故障留空。MusicKit 预热也可能产生 `$exception`，不要把它和连接结果相加。

| 授权阶段 | 失败原因示例 |
| --- | --- |
| `developer-token` | 未启用、请求超时、HTTP 状态分组或响应无效 |
| `sdk-load` / `sdk-configure` | 脚本加载失败、初始化失败或没有可用实例 |
| `authorize` | 弹窗被拦截或关闭、明确取消、拒绝访问、中断、Apple 未授权或缺少用户令牌 |
| `session` | 等待授权时会话已切换 |
| `apple-api` | 年报接口拒绝凭证且恢复失败、请求超时、限流、服务端错误、网络错误或响应无效 |

登录页关闭或 SDK 返回模糊错误时，本站会在前台等候两秒，给迟到的授权结果留出时间。没有收到结果时由用户决定是否重试。点「再试一次」产生新的 `attempt_id`。点「打开 Apple Music 登录页」会尝试聚焦现有窗口或用新的点击打开登录页，沿用当前 `attempt_id`。

本站点击取消记为 `cancelled`。窗口已关闭记为 `popup-closed`，SDK 报告流程中断记为 `aborted`，只有通用拒绝信息时保留 `unauthorized` 或 `authorization-error`。这些信号无法判断 Apple 页面是否出现订阅、设备或地区提示。已停止的登录窗口不能为新连接提供确认。

用户切回本站后，如果原登录页还开着且未收到确认，本站会提供一次「重新加载登录页」的机会。点击时会先复查当前会话，仍未确认才在原窗口加载登录页，不会再发起一次 MusicKit 授权。`reload` 不能证明用户输入过验证码。

收到当前窗口的授权确认后，本站会收起「重新加载登录页」按钮，等待 MusicKit 完成账户信息读取，再尝试关闭本次登录窗口。如果在核对账户时取消并重试，本站会继续等待已获授权的账户查询，记为 `restored`。核对成功后才保存地区并请求榜单。此阶段的账户信息错误记为 `account-info`，即使已有 `authorized` 状态，也不能据此判断年度榜单是否为空。

`auth_activation` 记录最后一次调用 MusicKit 授权时浏览器是否仍有临时用户激活。`auth_page` 记录整次授权期间本站页面是否曾隐藏（`hidden`）、仅失焦（`blurred`）或未观察到变化（`unchanged`）。复用会话、未调用授权或浏览器不支持时相应字段留空。

`auth_status` 保留本轮观察到的 MusicKit 状态，忽略授权开始前残留的失败值。状态 `-1` 记作 `unavailable`，可能来自 Apple 的订阅引导。单凭该值无法判断订阅、地区或服务状态。`denied` 表示拒绝授权，`restricted` 在取得有效用户凭证后仍可生成报告，`authorized` 只代表 SDK 已授权。`undetermined` 表示结果未定，无法读取时留空。

`result=auth-unavailable` 汇总多种失败。核对「Apple Music 连接失败」下方带订阅提示的记录时，筛选 `auth_stage=authorize` 且 `auth_reason=unavailable`。单独的 SDK 错误名 `SERVICE_UNAVAILABLE` 归为 `service-unavailable`。结构化 HTTP 状态优先于错误文本。个人接口的 401、403 不足以证明用户拒绝授权或凭证已过期。

年报接口拒绝凭证后，只有 MusicKit 已有不同的授权凭证时才会自动重试一次。手动重新连接时也会检查凭证。`auth_credential` 只记录比较结果。相同（`same`）的凭证会被拦下，不同（`different`）的凭证可以继续请求。

打开报告时若网站文件加载失败，`connect_result` 记录 `load-error`。检测到新版且能安全刷新时，同一标签页五分钟内最多自动刷新一次。刷新后恢复已保存会话的结果带 `asset_resume = true`，不重复记 `connect_click`。

从首页进入 Apple Music 报告时，首帧绘制期间只在 `sessionStorage` 暂存开始时间。渲染完成、正常离开或超时会清除标记。若同一标签页意外中断后在 90 秒内重新打开，且有已保存的会话，会尝试一次轻量渲染。`connect_progress.trigger` 为 `render-resume`，`connect_result` 带 `render_resume = true`，不重复记 `connect_click`。这个信号只能说明上次渲染没有正常结束，无法判断中断原因。

仅凭用户激活、页面状态或 MusicKit 的通用 `Unauthorized` 错误无法判定弹窗是否被拦截。首次打开登录页没有拿到窗口时，会提示用户手动打开。点「打开 Apple Music 登录页」后仍未拿到窗口，或 MusicKit 明确报告弹窗被拦截，才记作 `popup-blocked`。无法识别的原因记作 `unknown`，具体分类见[枚举](../src/lib/metric-fields.ts)。不上传外部页面、Apple 返回的错误原文、账号或令牌。

`report_ms` 为点击至本次操作结束的总时间。`auth_ms`、`fetch_ms` 和 `render_ms` 分别记录授权、请求数据、首次挂载所用时间。自动重试耗时累加，未执行的阶段留空。毫秒数取整到最接近的 50 毫秒，上限一小时。成功时保留原有 `report_duration` 分档。页面提前关闭时可能没有最终结果。

`api_group` 区分年报主请求、分页、目录、月度、往年、评分、资料库和近期播放。主请求错误按最终结果记为 `blocking` 或 `recovered`，补充请求失败记为 `degraded`。不发送接口 URL 或歌曲编号。

`file_type` 仅区分用户选择的文件类型 `zip`、`csv` 和 `other`。ZIP 内的 CSV 不算一次单独导入。每次选文件记录一次尝试，同一浏览器可能先成功再失败。没有文件名、内容或文件指纹，不能判断各次尝试是否使用了同一份文件。

| `import_error.reason` | 含义 |
| --- | --- |
| `missing-csv` | 未识别到可用的播放历史表，可能选了其他分卷 |
| `nested-zip` | 多个内层包都可能包含播放历史，或达到嵌套、数量、解压大小上限，需要手动解压选择 |
| `zip-extract` | ZIP 无法打开或解压 |
| `invalid-format` | 文件格式或播放历史表无法解析 |
| `no-plays-in-year` | 文件可读，但没有目标年份的播放记录 |
| `module-load` | 导入依赖或解析 Worker 启动失败。可按同页 `$exception` 的 `component = import` 和 `error_kind` 区分超时等原因 |

同一页面同一组件的加载异常只记录一次。一次失败可以同时出现 `import_error` 和 `$exception`，分析导入结果时只数前者。旧版会把 `TimeoutError` 归入 `Unknown`，不能以零次超时解释缺失值。

### 隐私和故障追踪

[浏览器](../src/lib/count.ts) 和 [Worker](../worker/src/counters.ts) 都检查 DNT 与 GPC。浏览器检测到任一信号时尝试清除本地统计编号、归因记录和待发队列。Worker 只接受同源 JSON。带页面编号的单事件上限 2048 字节，旧版单事件上限 1024 字节，`interaction_batch` 上限 8192 字节，按[事件定义](../src/lib/counter-schema.ts)校验类型、枚举、UUID 和数值范围，额外字段会被拒绝。204 表示请求已处理或跳过，不保证 PostHog 已收到，实际入库以 Activity 为准。

[浏览器投递](../src/lib/counter-delivery.ts)保留最多 32 个请求。离线、暂时失败、切到后台或离开页面时，会用当前标签页的 `sessionStorage` 暂存可复用访客的待发事件。恢复时只重试同一访客 5 分钟内通过完整校验的数据。临时访客只用内存。网络错误、408、429 和 5xx 最多重试三次，退避 0.5、2、8 秒，遵守 `Retry-After`。关闭标签页或队列溢出仍可能丢失事件。

`X-Replay-Delivery` 和 `X-Replay-Time` 在重发时保持不变。Worker 用发送时间、随机编号及批内位置生成稳定的事件 UUID。发送时间和接收时间相差超过 5 分钟时，以接收时间校正事件时间。[Worker 投递](../worker/src/posthog.ts)在后台最多尝试三次，按 Capture v1 的逐条结果只重发临时失败或未确认的事件。系统没有持久化服务端队列，不能保证每条都到达或只入库一次。

Worker 另建请求，设置 `process_person_profile: false` 和 `$geoip_disable: true`。不转发访客 IP 请求头、原始 User-Agent、完整 URL、登录凭据、播放记录、导入文件名、图片或报错正文。PostHog 可能记录 Worker 子请求的 [Cloudflare 固定地址](https://developers.cloudflare.com/fundamentals/reference/http-headers/#cf-connecting-ip-in-worker-subrequests)，不能用于定位访客。

浏览器捕获全局错误及未处理的 Promise 拒绝，按来源、异常类型和首个可信位置去重，没有可信位置时改用 `error_origin`，每次页面加载最多 10 种。浏览器从错误中提取组件、错误类型和最多五个已知本站构建文件的行列号。外部脚本、函数名、参数和原始堆栈不发送。Worker 使用 `@posthog/core` 生成固定的错误说明，按受控异常类型和位置，或 MusicKit 初始化、模块加载和三个海报故障阶段分组。缺少可信帧时仍保留故障类别，全局错误和未处理的拒绝另按 `error_origin` 分组。初始化和模块错误在同一页面按类别与组件去重。当年个人海报故障的一次请求同时生成 `poster_export_error` 和 `$exception`，计算导出失败次数只看前者。

Worker 线程中未捕获的错误会转到页面的 `window`，此时 `event.error` 为空，但事件带有构建文件的行列号。浏览器用它补上可信帧，并从固定的异常类型列表中匹配类型。错误正文只在本机用于归类，不发送。

`error_origin` 只在没有可信帧时出现，说明位置缺失的原因。旧版本没有此字段。

| `error_origin` | 含义 |
| --- | --- |
| `resize-observer` | 浏览器推迟了同一帧内的尺寸通知，没有异常对象 |
| `masked-script` | 跨域脚本出错，浏览器隐藏了全部细节。MusicKit 属于这类脚本，但不能据此认定来源 |
| `site-chunk` / `site-page` | 本站构建文件不在[允许列表](../src/lib/metric-fields.ts)中 / 错误来自页面内联脚本 |
| `musickit` / `external-script` | 堆栈顶部是 MusicKit / 其他外部脚本。不记录地址 |
| `injected-script` | 浏览器扩展或内置浏览器注入的脚本。不记录名称 |
| `thrown-value` / `thrown-object` / `thrown-empty` | 抛出或拒绝的是文本等基本类型 / 普通对象 / 空值，没有堆栈 |
| `no-location` | 标准异常，但浏览器没有提供位置 |

## 诊断看板

[访客与转化](https://us.posthog.com/project/831593/dashboard/2533919)的诊断表跟随日期筛选器，默认最近 7 天。空白表示未采集。旧版连接按会话计，新版按连接尝试计，两者分开呈现。

| 看板明细 | SQL 与口径 |
| --- | --- |
| [渠道与推广活动](https://us.posthog.com/project/831593/insights/ymdBBQgC) | [渠道转化](posthog/diagnostics/channels.sql)，按短链分发渠道归因，保留来源明细、连接、报告和导出数据 |
| [首次、本次与最近已知来源](https://us.posthog.com/project/831593/insights/FnxTJ0Vb) | [来源判定](posthog/diagnostics/attribution.sql)，各行访客不可直接相加 |
| [保存与分享的操作结果](https://us.posthog.com/project/831593/insights/AO9Lbvqs) | [导出编号配对](posthog/diagnostics/posters.sql)，筛选边界可能截断一侧 |
| [连接停在哪个阶段](https://us.posthog.com/project/831593/insights/9bajQoh9) | [最后阶段与结果](posthog/diagnostics/connections.sql)，30 分钟从最后一次连接信号算起 |
| [页面浏览、退出与 Web Vitals](https://us.posthog.com/project/831593/insights/63KEy9oP) | [原生与业务 PV 对照](posthog/diagnostics/web.sql)，按设备展示有样本页面和性能 P75 |
| [交互事件的断档与重复](https://us.posthog.com/project/831593/insights/oLSTI3zN) | [页面内序号检查](posthog/diagnostics/delivery.sql)，只检查已收到的首尾序号之间的缺口 |

## 更新 PostHog 报表

在 [发行日报](https://us.posthog.com/project/831593/dashboard/2533453) 打开原 Insight 并替换 SQL，保留原卡片和订阅关联。日报取上海时间昨天，其他分析取最近七天。部署前没有 `page_view` 或设备信息的事件不会补算访客。

| 报表 | 查询 | 操作 |
| --- | --- | --- |
| [昨日渠道表现](https://us.posthog.com/project/831593/insights/zg6YITOE) | [channels.sql](posthog/channels.sql) | 原位更新，补充渠道访客、推广活动、页面浏览和示例末页到达 |
| [昨日连接、导入和海报回流](https://us.posthog.com/project/831593/insights/X0y4eeBu) | [outcomes.sql](posthog/outcomes.sql) | 原位更新，包含全站去重访客和临时页面次数 |
| [昨日 Apple Music 接口异常](https://us.posthog.com/project/831593/insights/Ew2xQbMT) | [api.sql](posthog/api.sql) | 原位更新，按接口组和影响范围拆分 |
| 昨日设备与浏览器 | [devices.sql](posthog/devices.sql) | 新增为 SQL 表，如需日报邮件展示，在原订阅中勾选新表 |
| 地区与城市 / 章节 / 分阶段 P95 | [regions.sql](posthog/regions.sql) · [chapters.sql](posthog/chapters.sql) · [speed.sql](posthog/speed.sql) | 可在 SQL 编辑器单独查看 |

四条邮件告警共用 [上一完整小时](https://us.posthog.com/project/831593/insights/7fB1IZXx)。用 [alerts.sql](posthog/alerts.sql) 原位更新，保留已有列名、收件人和每小时检查频率。

- `rate_limits > 4` 只看阻断报告的 429。多个补充接口同时失败不会计入。
- `report_gap > 0` 统计上一个完整小时结束的连接。至少 10 次取得授权会话，排除取消、弹窗被拦和授权不可用，且没有成功打开当年报告。
- [导入文件识别失败](https://us.posthog.com/project/831593/alerts?alert_type=insights&alert_id=01a29298-e2b7-7d9f-b0bf-0852a93f18ff)（`import_spike > 0`）要求至少 5 个浏览器参与导入，其中至少 3 个遇到文件识别、解压或格式错误（`file_failures`），且占比至少 40%。
- [导入模块加载失败](https://us.posthog.com/project/831593/alerts?alert_type=insights&alert_id=01a2bb89-3b67-777b-beb0-3f7cdb8342ee)（`import_load_spike > 0`）要求至少 2 个浏览器遇到 `module-load`（`load_failures`），且占比至少 40%。

两条导入告警的分母 `import_clients` 是上一完整小时内出现导入开始、成功或失败事件的不同 `distinct_id` 数，包含跨小时才返回结果的导入。按浏览器去重，无法保存标识时按临时页面计，排除旧版一次性编号和 `utm_content=smoke`。同一浏览器每类失败最多计一次，重试成功不会抹掉之前遇到的问题。没有当年记录不计为失败。`import_starts` 和 `import_errors` 保留次数口径供排查。

保存后确认四条告警仍启用，订阅时间、时区和所选卡片保持预期。查询只读验证不会发送测试邮件。
