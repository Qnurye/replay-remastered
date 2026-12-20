# 可选统计

浏览器只请求同源的 `/c`。Cloudflare Worker 校验字段后在后台调用 [PostHog Capture API v1](https://posthog.com/docs/api/capture-v1)。没有前端分析 SDK、自动采集、用户档案或会话回放。报告、授权、文件导入、保存和分享都不等待统计服务。

## 配置与停用

1. 在 PostHog 创建独立项目，取项目的 **Project token**（`phc_` 开头）。不用个人 API key、项目管理密钥或浏览器里的 `VITE_*` 密钥。
2. 在 GitHub 仓库的 Settings → Secrets and variables → Actions 配置下一表的两项。EU 项目先填区域，避免走默认的 US 地址。
3. 统计代码进入 `main` 后，运行 Actions → Deploy → Run workflow，或等下一次 `main` 部署。设置仓库变量本身不会重新构建。
4. 生产站打开 [示例](https://replay.qnury.es/?demo=crate)，在 Network 里检查 `POST /c` 和 PostHog 的 Activity。应看到 `demo_start` 一次。翻到示例末页并保存，不能出现个人报告和导出事件。检查 `/26` 跳转可用 `curl -I https://replay.qnury.es/26`，HEAD 不记回流。
5. 关闭时删除 GitHub 中的 `POSTHOG_PROJECT_TOKEN` 并重新部署。新构建不发送请求，Worker 同时将区域设为 `off`，旧页面即使发来请求也不转发。要彻底撤销令牌，还应删除 Worker 的同名 secret 并在 PostHog 中轮换该 token。

| 位置 | 名称 | 值 |
| --- | --- | --- |
| Actions secret | `POSTHOG_PROJECT_TOKEN` | 仅用于事件写入。留空即关闭 |
| Actions variable | `POSTHOG_REGION` | `us`（工作流默认）或 `eu`，必须与项目所在区域一致 |

[部署工作流](../.github/workflows/deploy.yml) 只把布尔值 `VITE_ENABLE_COUNTERS` 提供给 Vite。令牌由 [Wrangler 的 secrets 文件](https://developers.cloudflare.com/workers/wrangler/commands/workers/) 随 Worker 部署，临时文件在步骤退出时清除。启用时目标为 `https://us.i.posthog.com` 或 `https://eu.i.posthog.com`。本地与预览域名不采集。自行部署需把客户端和 Worker 的生产地址同时改成自己的域名。

### 部署标记

生产项目由 [posthog.json](../posthog.json) 指定，当前为 US Cloud 的 `831593`。在 PostHog 为 `Qnurye/am-rereplayed` 配置 [GitHub Actions 可信工作负载](https://posthog.com/docs/workload-identity/github-actions)，事件限定为 `push`，分支限定为 `refs/heads/main`，工作流限定为 `Qnurye/am-rereplayed/.github/workflows/deploy.yml@refs/heads/main`。服务账号只需 `annotation:write`，该权限也支持查询已有标记。

仅在实际部署且生产端点验证通过后，独立的 `annotate-production` 任务才会使用 `contents: read` 和 `id-token: write`。脚本用 GitHub OIDC 身份[交换短期授权](https://posthog.com/docs/workload-identity/token-exchange)，按 Actions 运行链接查询已有标记，然后通过 [Annotations API](https://posthog.com/docs/api/annotations) 记录项目级标记，包含验证通过的 UTC 时间、短 SHA 和运行链接。同一 run 重新执行时跳过已有标记。手动运行、预览和仅验证构建均跳过。标记失败会在 Actions 中提示，不会回滚站点。

部署标记独立于访客统计开关。首次推送后，核对 Actions 任务输出和 PostHog 趋势图中的 `Replay production` 标记。无需为此配置个人 API key。

## 字段和触发条件

- `ref` 只取 `direct`、`poster`、`v2ex`、`jike`、`x`、`hn`、`github`、`sspai`、`wechat`、`xhs`、`other`。只匹配域名及其子域，缺失的来源归入 `direct`。社交应用可能省略来源，无法精确区分直接访问和应用内跳转。
- `locale` 为界面语言，海报入口则读取请求的首选语言并归入支持的七种语言。`country` 使用边缘节点提供的两位国家或地区码，未知记为 `XX`。
- `source` 只用于个人报告及海报事件，值为 `apple-music` 或 `local`。给已有 Apple Music 报告补充历史仍属于原报告。`status` 只用于 `api_error`。
- `demo_variant` 仅有 `crate`、`classical`、`singles` 三个值。示例打开、从示例直接发起的连接及其结果使用同一值。回到首页后重新连接或在错误页重试不会沿用示例属性。旧页面的示例计数可能没有这个字段。
- 每个事件都有独立的随机 `uuid` 和一次性 `distinct_id`，使用服务器时间。显式设置 `process_person_profile: false`、`$geoip_disable: true`。它们不能用来跨事件识别同一访客。Worker 新建请求头，正文不含访客 IP、浏览器标识、原始 URL、Apple 标识、错误正文或听歌数据。
- PostHog 可能在入库时添加 `$ip`。当前链路中它是 [Cloudflare 跨区域 Worker 子请求的固定地址](https://developers.cloudflare.com/fundamentals/reference/http-headers/#cf-connecting-ip-in-worker-subrequests)，不能用于定位访客。需要移除此字段时，可在 [项目设置](https://posthog.com/docs/privacy/data-storage) 启用 Discard client IP data。
- [浏览器](../src/lib/count.ts) 忽略 DNT 和 GPC 已开启的访问，无分析 Cookie。Worker 同样检查这两个请求头。浏览器不加载 PostHog 脚本。

| 事件 | 定义 |
| --- | --- |
| `landing_view` | 普通首页首次打开。直接打开有效示例、加载状态切换或返回首页不重复计数 |
| `demo_start` | 通过公开示例链接或错误页入口成功打开示例。示例的翻完、翻面、保存和分享不计入个人报告 |
| `connect_click` | 用户主动尝试打开 Apple Music 报告，包括复用授权和手动重试。预热 `/token` 和内部自动重授权不增加次数 |
| `connect_result` | 一次主动连接结束时只发一次。页面提前关闭或请求被拦截时，结果可能缺失 |
| `import_start` / `import_error` | 选择文件，以及未被取消的失败尝试。含补充当前报告的导入 |
| `report_ready` | 当年非空个人报告进入展示页。少于十首也计入。旧年份、空榜和示例不计入以下报告事件 |
| `report_end` | 每份报告首次进入海报页，允许跳章，重复翻到末页不重计 |
| `poster_flip` | 同一份报告第一次主动切到 B 面。单面海报、重复切换、离开末页再进入都不额外计数 |
| `poster_save` | 发起 PNG 下载，包括系统分享不可用而改用下载 |
| `poster_share` | 系统文件分享正常返回。取消不计，无法证明收件人已收到 |
| `poster_export_error` | 当年个人报告的海报失败。`stage` 为 `render`（含 PNG 编码）、`download` 或 `share`。取消不计，成功降级下载只记 `poster_save` |
| `poster_visit` | 海报专用 `GET /26` 或 `/26/`，排除 HEAD 和明确标记的预取。重复访问和部分预览机器人仍可能计入 |
| `api_error` | Apple Music 请求返回 `401`、`403`、`429` 或 `5xx`，单次拉取内每类最多一次。含补充接口，可能同时有成功报告 |
| `$exception` | 仅含固定技术故障分类。不会自动捕获浏览器异常 |

### 连接结果和耗时

`connect_result.result` 取 `success`（当年非空报告）、`empty`（空榜）、`outdated-year`（旧年份）、`auth-cancelled`（取消或拒绝授权）、`auth-unavailable`（授权不可用）、`no-developer-token`（缺开发者令牌）、`network`（网络或其他接口故障）或 `load-error`（模块加载失败）。

仅成功时发送 `report_duration`，计时从主动连接开始，到报告首次挂载完成，包含用户授权和自动重试。按秒从低到高分成 `under-2s`、`2-5s`、`5-10s`、`10-30s`、`30s-plus`，每档含下界，不含上界。不会上传精确耗时。

### Error Tracking

浏览器只提交固定的 `client_error.issue` 或海报失败阶段。Worker 用 `@posthog/core` 构造无原始堆栈的 `ReplayError`，按 [自定义指纹](https://posthog.com/docs/error-tracking/grouping-issues) 分为 `replay-musickit-init`、`replay-module-load` 和 `replay-poster-render`、`replay-poster-download`、`replay-poster-share`。前两类在一次页面访问中各最多一次，避免预加载与点击重报。拒绝授权、取消分享和普通的解析失败不会生成异常。

当年个人报告的海报故障会在同一个请求里产生一条 `poster_export_error` 和一条 `$exception`。两者各有独立随机标识，统计失败次数时只取前者。示例或旧年份的海报故障只生成技术异常。`client_error` 是站内请求名，PostHog 中直接查看 `$exception` 和 Issues。

`/26` 返回不可缓存的 302。启用时固定片段 `#26` 让本页后续事件归类为 `poster`，页面初始化立即移除，刷新后不保留。它与任何用户、原图或单次分享都无关联。未启用统计时直接返回首页。发布正文用首页或示例链接，保留短地址给海报。

`POST /c` 只接受同源的 JSON 白名单组合，正文上限 256 字节，拒绝额外字段。204 表示请求已处理或跳过。它不保证 PostHog 已收到事件。Worker 不保存待重试队列，超时、非成功响应或单事件未确认只写固定告警及必要的 HTTP 状态码。检查数据链路要以 Activity 实收为准。

## 在 PostHog 查询

在 [SQL 编辑器](https://posthog.com/docs/data-warehouse/sql) 用事件总数统计。[发行日报](https://us.posthog.com/project/831593/dashboard/2533453) 用 [时区函数](https://posthog.com/docs/sql/functions) 明确按上海时间取昨天，项目使用 UTC 也适用。使用不同日期窗口时保持所有分子、分母一致。

### 本季累计

```sql
SELECT event, properties.source AS report_source, count() AS n
FROM events
WHERE event IN (
    'landing_view', 'demo_start', 'connect_click', 'connect_result', 'import_start', 'import_error',
    'report_ready', 'report_end', 'poster_flip', 'poster_save', 'poster_share',
    'poster_export_error', 'poster_visit', 'api_error', '$exception'
)
AND toDate(toTimeZone(timestamp, 'Asia/Shanghai')) >= toDate('2026-12-20')
AND toDate(toTimeZone(timestamp, 'Asia/Shanghai')) < toDate('2027-01-16')
GROUP BY event, report_source
ORDER BY event, report_source
```

### 每日来源与错误分布

```sql
SELECT
    toDate(toTimeZone(timestamp, 'Asia/Shanghai')) AS day_cn,
    event,
    properties.ref AS channel,
    properties.locale AS language,
    properties.country AS country_code,
    properties.source AS report_source,
    properties.status AS api_status,
    count() AS n
FROM events
WHERE timestamp >= now() - INTERVAL 7 DAY
AND event IN ('landing_view', 'demo_start', 'connect_click', 'connect_result', 'api_error',
              'import_start', 'import_error', 'report_ready', 'report_end', 'poster_flip',
              'poster_save', 'poster_share', 'poster_export_error', 'poster_visit')
GROUP BY day_cn, event, channel, language, country_code, report_source, api_status
ORDER BY day_cn DESC, n DESC
```

### 分示例查看连接结果与耗时

```sql
SELECT
    coalesce(properties.demo_variant, 'unattributed') AS sample_name,
    properties.result AS outcome,
    properties.report_duration AS duration_bucket,
    count() AS attempts
FROM events
WHERE event = 'connect_result' AND timestamp >= now() - INTERVAL 7 DAY
GROUP BY sample_name, outcome, duration_bucket
ORDER BY sample_name, attempts DESC
```

### 读数

| 观察项 | 算法 |
| --- | --- |
| 连接到生成 | `source = apple-music` 的 `report_ready` ÷ `connect_click`。包含已有会话，不能等同于登录弹窗的成功率 |
| 从示例连接 | 按相同 `demo_variant` 分组，比较 `connect_click` 与 `demo_start`。再按 `connect_result.result` 区分取消、空榜、旧年份和故障 |
| 末页到达 | `report_end` ÷ `report_ready`，建议分别看两种报告来源 |
| 海报翻面 | `poster_flip` ÷ `report_end`。分母也包含只有一面的海报 |
| 导出意愿 | (`poster_save` + `poster_share`) ÷ `report_end`。重复保存可能超过 100% |
| 海报回流 | 看 `poster_visit`，再单独看 `ref = poster` 的 `report_ready` |
| 导入排障 | `import_error` ÷ `import_start`。已存在的报告也可追加导入，所以不能直接用 `local` 报告数推算失败数 |

分母为零时留空。使用 Total count。独立随机标识无法支持跨事件漏斗、去重用户、留存或朋友回图判断。跨日、拦截以及重复操作都会影响比值。
