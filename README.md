# Replay, Rewritten

**年度第一名的背面，放哪首？**

*What’s on the B-side of your #1?*

[打开年度唱片](https://replay.qnury.es/) · 免登录示例 [唱片漫游](https://replay.qnury.es/?demo=crate) / [古典收藏](https://replay.qnury.es/?demo=classical) / [追新单曲](https://replay.qnury.es/?demo=singles)

<img src="docs/sample.png" width="270" alt="唱片漫游示例海报。正面是第 1 名，背面是第 91 名，封面由程序绘制。" />

一张以 Apple Music 年度榜为原料的双面唱片。正面放听得最多的歌。翻到背面，可能是一首早就被你忘在榜单深处的录音。在「唱片漫游」的示例里，它排第 91 名。

- **色带**按榜单顺序排列每张封面的底色。色调只看有原始底色的封面。本机导入时，浏览器生成唱片套和配色。
- **音乐年龄**依次参考作曲年代、标题里的录音年份和发行年份。若在平均年份那年满 18 岁，到报告年份会是几岁？至少 5 首歌有年份，且覆盖榜单的 60% 才计算。结果只描述歌单。
- **背面**从其他录音里挑出最接近平均年份的一首，距离相同时优先排名靠前的。年份不足时按名次选，没有第二首可用录音就只做单面。
- **个人海报**用色带绘制唱片套，保留名次、数据区间和可用的年份，省去真实封面、曲名与艺人。末页可以翻面，轻点海报看大图。保存和系统分享使用同一张 1080 × 1920 PNG，文件名标出当前封面的名次。还可下载下一季的本地日历提醒。上图是带程序封面的示例版。

各章右上角的「怎么算的」会打开本章的取数方式、实际样本和缺失项。长曲名优先换行，唱片架上可以点开长标题。平板横屏把唱片和榜单并排展示。

## 数据与隐私

浏览器直接向 Apple 读取年度数据，并在本机完成分析和绘图。本站没有用户账户、报告数据库或在线海报库。所有海报印同一个短地址 [replay.qnury.es/26](https://replay.qnury.es/26)，它指向首页，无法借此取回任意一份报告。

| 数据 | 去向 |
| --- | --- |
| Apple Music 授权 | 浏览器从 Apple 加载 MusicKit JS。Worker 的 `/token` 签发限定来源、有效期 12 小时的开发者令牌。用户令牌只用于向 Apple 请求数据，本站在当前浏览器 `localStorage` 保存登录状态，最多 30 天。可在菜单退出。 |
| 年度榜和封面 | 浏览器向 Apple 请求数据、封面及可用的试听片段。可选的 `/artwork-proxy` 只代理 Apple 图片域名下的图片。 |
| 播放历史 | CSV 或 ZIP 在浏览器后台线程解析，文件和分析结果不上传。主动打开歌曲外链会访问 Apple Music。 |
| 海报和提醒 | 浏览器生成文件，由用户决定是否保存、分享或导入日历。提醒是当地时间 2027 年 12 月 1 日 09:00，无需邮箱。 |
| 可选统计 | 生产站可由 Worker 向 PostHog 发送事件次数。项目未配置时关闭。本站不加载分析脚本、不设置分析 Cookie、不录屏、不为访客分配持久标识。 |

启用统计时只统计以下事件。附带来源类别、界面语言、国家或地区码，部分事件有报告类型或错误类别。Worker 不向统计服务转发访问者的 IP 请求头、浏览器标识、原始来源网址、令牌、文件名、听歌数据或图片。浏览器启用 DNT 或 GPC 时跳过统计。具体字段与部署方式见 [统计说明](docs/analytics.md)。

| 事件 | 触发时机 |
| --- | --- |
| `demo_start` / `connect_click` | 打开示例 / 主动连接或重新打开个人报告 |
| `import_start` / `import_error` | 选择文件 / 读取模块加载失败、解析失败或没有目标年份的数据 |
| `report_ready` / `report_end` | 当年非空个人报告打开 / 首次到达末页 |
| `poster_save` / `poster_share` | 发起图片下载 / 系统分享正常返回 |
| `poster_visit` / `remind` | 访问海报短地址 / 发起日历文件下载 |
| `api_error` | Apple Music API 返回 401、403、429 或 5xx |

## 常见问题

**没有订阅也能体验吗？**

三个示例都能直接打开，排名、时长和配色均为模拟数据。示例末页会预先加载 MusicKit 和开发者令牌，加载失败也能看图和保存。只有主动连接才会读取个人榜单。

示例和本机报告按设备的语言地区和时区选择 Apple Music 搜索入口。点开外链时，浏览器将搜索词直接交给 Apple。来自 Apple 年榜的作品沿用原链接。

要读取自己的年度榜，需要有 Apple Music 订阅且 Apple 已提供对应的榜单。也可以用本机播放历史单独生成报告，实际章节取决于文件里的字段。

**为什么登录窗口没出现？**

有效会话可以直接恢复。如果停在授权步骤，可以允许弹窗后重试，或在授权失败页复制首页链接，用 Safari 或 Chrome 打开。剪贴板不可用时会显示可选中的网址。遇到限流请稍后再试。内置浏览器、不同运营商和不同地区的实际体验仍需实测。

**为什么提示部分内容载入失败？**

网络中断或页面打开后站点发布了新版，都可能导致某个章节无法载入。关闭提示可以继续查看已加载的内容。刷新会关闭当前报告，本机导入的文件需要重新选择。

**在安卓或电脑上能用吗？**

可在现代浏览器打开示例。不支持系统文件分享时会改用下载。真实连接取决于当前浏览器能否加载 MusicKit 和完成授权。

**为什么看到的是另一个年份？**

页面显示 Apple 返回的最新可用年度。旧年份或空榜不会进入本季个人报告计数。部分地区或账号可能还没有当年数据。

**报告统计到哪天？**

首屏和海报标出来源与范围。Apple 年榜没有提供截止日，拿到 12 月的月榜也不能据此认定全年完整。再次连接可以重新取榜。本机文件显示报告年内首末两次播放的日期，补齐后可以重新导入。在 Apple 年榜里导入文件时，日期只指本机记录，年榜排名保持原样。示例标出模拟月榜覆盖的月份。

**导入后为什么看不到某些数字？**

前十时长是把这些曲目各放一遍所需的时间。文件缺少曲长时，按该曲的平均播放时长估算，限制在 45 秒到 15 分钟，显示约数。两项都缺时省去合计。听歌画像还需要至少 20 首歌和足够的专辑、发行年及艺人信息。点「怎么算的」可看还差多少。

播放记录中若有时长或跳过标记缺失，对应的总时长或跳过率会留空，并注明缺了多少次播放。时长不全时，按播放次数选出听得最多的一天。文件有播放次数字段时只统计正整数，没有这个字段时每行算一次播放。

**本机文件从哪里来？**

在 [Apple 数据与隐私](https://privacy.apple.com/) 申请 Apple Media Services 数据副本。使用包含 `Apple Music - Play History Daily Tracks.csv` 的 ZIP 或直接选择该 CSV。压缩包有多层时，请先解压到包含 CSV 的那层。首页导入只取 2026 年，已打开的 Apple Music 报告按其实际年份筛选。统计按文件记录日期计算，可在「怎么算的」查看起止日期。导入榜单和 Apple 提供的年度榜可能不同。

## 本地开发

Node.js 22，pnpm 10。普通示例和文件导入无需开发者凭据。

```sh
pnpm install --frozen-lockfile
pnpm run dev
```

本机示例地址是 [127.0.0.1:5173/?demo=crate](http://127.0.0.1:5173/?demo=crate)。首页保留连接与导入两个入口。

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
pnpm exec wrangler deploy --dry-run --config worker/wrangler.toml
```

[生产工作流](.github/workflows/deploy.yml) 在 `main` 更新或手动运行时构建。部署需在 GitHub Actions 中配置 `CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID` 和 Worker 的 `MUSICKIT_PRIVATE_KEY`。自行部署还需替换域名、来源白名单、签名标识、[站点常量](src/lib/season.ts) 与页面元数据。

## 许可与归属

[MIT](LICENSE)。独立项目，与 Apple 无关。Apple and Apple Music are trademarks of Apple Inc., registered in the U.S. and other countries.
