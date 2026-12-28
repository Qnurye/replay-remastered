# GTM 交互实验

[打开 PostHog 看板](https://us.posthog.com/project/831593/dashboard/2533974) · [查看埋点定义](../../analytics.md#gtm-交互实验)

默认窗口为最近 7 天。每份 SQL 的 `{filters}` 使用 PostHog 的日期和属性筛选。先按来源分开比较 Apple Music、本机导入和示例。以 `utm_content=smoke` 标记的流量单列为「验收」。示例的画像由样本决定。若要分析实际听众，筛选 `source` 为 `apple-music` 或 `local`。

### 渠道短链接

[独立查询](short-links.sql)按[短链接分发平台](../../analytics.md#渠道短链接)统计。仅纳入筛选期内收到 `page_view` 的持久匿名浏览器，排除验收流量。保留所有 `source`，以免过滤掉没有报告来源的首页事件。每条链接内按浏览器去重，报告转化率为生成过个人报告的访客数除以访客数。换浏览器或访问多条链接会分别计入。

「其他已知来源」表示本次识别的渠道与短链接分配的平台不同。「来源不明」包含直接访问和未知来源。下载仅表示发起下载，系统分享正常返回也无法确认对方收到了图片。

### 看板

| 看板卡片 | 口径 | 查询 |
| --- | --- | --- |
| [章节平均活跃时长前十](https://us.posthog.com/project/831593/insights/X3xmXYCH) | 合并每次进入的计时片段后按访次取平均。只比较已计时的报告章节，来源相同的章节一起计算。样本量见下方停留明细。 | [SQL](ranking.sql) |
| [看到 Tab 后，用户切了几次](https://us.posthog.com/project/831593/insights/6VDSS4Q7) | 每次页面访问只计一次。首次进入视口作为曝光，按实际切换和 5 秒内反向切回的次数分组。自动动画、重选、取消和操作受阻均不增加切换次数。 | [SQL](tab-patterns.sql) |
| [哪些页面停留最久](https://us.posthog.com/project/831593/insights/pOktWoZp) | 每次进入页面算一访次。先合并同一次访问的计时片段，再计算均值和分位数。活跃时间排除后台、弹层遮挡和连续无操作 30 秒后的时间。缺少计时片段的访问只计入进入次数。人均累计按有计时的持久匿名编号去重。 | [SQL](dwell.sql) |
| [Tab Bar 有多少人主动来回切换](https://us.posthog.com/project/831593/insights/oIvr6Yow) | 以实际进入视口的 Tab 访次为分母。5 秒内反向切回原选项算一次往返，至少两次往返记为反复切换。仅统计接受的手动切换，排除自动演示。访客只统计有持久匿名编号的浏览器。 | [SQL](tabs.sql) |
| [听歌画像与页面版本的停留和互动](https://us.posthog.com/project/831593/insights/lXTzeiJH) | 按来源、画像和实际页面版本比较。互动指本章内容操作或成功切换 Tab，排除通用导航。停留时间只计算有计时片段的访次。示例画像来自示例数据。人均累计按有计时的持久匿名编号去重。 | [SQL](preference.sql) |
| [不同听众能看到哪些章节，又会回看哪些](https://us.posthog.com/project/831593/insights/wYNaz6xg) | 按听歌画像比较。每个报告版本只给实际包含的章节贡献一次分母。到达率按可见报告计算，回看率按已到达报告计算。回到被弹层遮挡的页面不算回看。 | [SQL](reach.sql) |
| [iOS Safari 和其他平台的 Tab 操作结果](https://us.posthog.com/project/831593/insights/qXLg1Hta) | 按系统、浏览器和输入方式拆分。重选、动画阻挡和取消各自计数。间隔中位数只用同一前台片段内的连续尝试。这张表不能测量屏幕刷新率。 | [SQL](tab-input.sql) |
| [反复探索、操作受阻和后续进展](https://us.posthog.com/project/831593/insights/TAtSBR48) | 同页两次快速切回视为反复探索。非 Tab 控件一秒内邻近三连点，或 Tab 两次受阻，是受阻线索。另列重选至少三次且从未切换的访次。进展指最后一次信号后本次页面加载内切换成功、翻章或触发连接、保存、分享。行为不能确定情绪。 | [SQL](signals.sql) |
| [不同渠道的阅读深度和海报意图](https://us.posthog.com/project/831593/insights/4bdvSxbY) | 每份报告单独计算实际到达的不同章节占本报告可用章节的比例。只比较有章节清单的报告。海报意图包含点击保存、分享或从示例连接 Apple Music。 | [SQL](channels.sql) |
| [各页面的按钮、外链和展开项](https://us.posthog.com/project/831593/insights/eJ2K5Xzv) | 按页面和动作统计触发次数。重复使用指同一次页面访问中触发相同动作至少两次。Tab 操作单独统计。下载和分享按钮只代表意图，成功与否另看结果事件。 | [SQL](controls.sql) |
| [从哪些章节往返，怎么翻页](https://us.posthog.com/project/831593/insights/yl3iUpGE) | 按实际章节名统计用户发起的跳转，目录操作归回打开目录前的章节。按键、边缘轻点、滑动、选章和重看分开。重复跳转按同一报告内相同方向和方式计算。 | [SQL](journey.sql) |
| [近期操作序列和手势轨迹](https://us.posthog.com/project/831593/insights/zzw1FkSU) | 最近 200 条按临时页面编号分组，同组按序号正序阅读。时间从打开页面起算，间隔是同类操作在前台的间隔。轨迹点为横格、纵格和手势内毫秒，网格为 16 × 24。手势与触发的动作分别占一行。 | [SQL](sequence.sql) |

## 操作提示与预览

[功能展示查询](discovery.sql) 按页面访次统计四个功能的展示率，并单列看到第一页提示后 10 秒内通过滑动翻页的访次。只看上线后的时间段，排除示例和验收流量。分母包含未停留到提示出现、只用键盘或不具备对应功能的访次。结果能说明使用情况，无法直接推断提示带来的增量。可在 [操作序列](sequence.sql) 中按 `feature_reveal` 核对先后顺序。

## 如何解读

- 对比偏好时，先看同类报告有多少份包含目标章节，再看实际到达、回看、活跃时长和互动率。假设一份报告含三章，访问顺序是甲、乙、甲，阅读深度为 2/3，甲回看一次，丙未到达。没有丙的报告不进入丙的分母。
- 同一个页面版本可能由画像决定，画像与版本的效果不能直接分离。按 `content_variant`、`report_kind`、`has_history`、`$device_type`、`$os`、`$browser` 或渠道筛选，优先比较同一版本、相似来源和相近样本量的访次。曝光少时结合中位数核对均值。
- `listener_type` 中的 `album` 和 `single` 对应专辑与单曲偏好，`fresh`、`balanced` 和 `archival` 对应新旧倾向，`loyal` 与 `open` 对应集中与分散。另有展示层的 `album-pop`、`single-pop` 和无法分类的 `unclassified`。不发送原始榜单或画像文案。
- 四组 Tab 为音乐年龄 `release-era`、作曲人 `composers`、月度回顾 `year-pulse` 和分享海报 `share-poster`。从 A 切到 B 后 5 秒内切回 A 记为一次快速切回。A → B → A → B 含三次有效切换、两次快速切回。点同一项记为 `reselect`。动画或导出期间无法切换时记为 `blocked`，手势取消记为 `cancelled`。
- 检查可能受阻的访问时，先看控件、禁用状态和行为顺序。邻近连点指同一控件连续三次轻点在一秒内完成，前两次的起点与最后一次在横纵轴上分别相差不超过一格。连续四次可产生两个重叠信号。快速点按本身无法区分兴奋、困惑和操作失败。
- `gesture` 是物理操作，`ui_action`、`tab_interaction` 和 `screen_navigation` 是界面动作，两者不能相加当作点击量。操作表只展示页面临时编号前八位。精确复核时用完整 `page_instance` 和 `seq`，检查序号缺口和源事件。跨页重载后另起序列。
- 浏览器访客只对 `visitor_scope = browser` 的随机编号去重。访次包含仅当前页面可用的匿名编号。操作被拦截、页面被系统终止或统计窗口截断时，部分片段可能缺失。查询不补造事件。
