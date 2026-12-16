# Replay, Rewritten

用同一份官方 Apple Music 年度数据，以专辑封面与颜色为主体重新讲述你的一年。纯网页、开源、本地计算，与 Apple 无关。

## 本地演示运行

```bash
pnpm install
pnpm run dev
```

打开浏览器访问 `http://127.0.0.1:5173`，无需 Apple Developer 凭据即可体验完整的 2026 示例报告（3 类听众画像、4 类边缘状态、30 秒试听、1080×1920 分享图合成与 Tier B 隐私导出 CSV 本地解析）。

## 本地接入真实 Apple Music（不提交私钥）

公开标识符已写入 `worker/wrangler.toml` 与 `.env.example`：

- Media ID：`media.com.qnurye.replayweb`
- Key ID：`H4YTKRV6SU`
- Team ID：`H85ZAMH38N`

本地联调时由你自己通过 1Password CLI 注入 `.p8` 私钥运行本地 `/token` 服务：

```bash
cp .env.example .env.local
op run --env-file=.env.local -- pnpm run token-server
```

另开终端启用真实 MusicKit 模式启动前端（Vite 会把 `/token` 与 `/artwork-proxy` 代理到 `127.0.0.1:8787`）：

```bash
VITE_ENABLE_LIVE_MUSICKIT=true pnpm run dev
```

## Day 0 验证（6 项官方接口实测）

```bash
op run --env-file=.env.local -- pnpm run day0
```

若已通过页面 MusicKit 授权取得 `Music-User-Token`，可附带环境变量验证 `/v1/me/music-summaries` 全部 6 项：

```bash
APPLE_MUSIC_USER_TOKEN="<your-music-user-token>" op run --env-file=.env.local -- pnpm run day0
```

## 验证命令

```bash
pnpm run check
pnpm test
pnpm run build
```

## 隐私与架构说明

- 所有统计计算与 9:16 分享图合成均在浏览器本地完成。
- Music User Token 仅存于页面内存，不写入 `localStorage`、`sessionStorage` 或 Cookie，刷新即失效。
- Tier B 深度模式通过浏览器 Web Worker 本地解析 `Apple Music - Play History Daily Tracks.csv` 或隐私导出 ZIP，文件不离开设备。
- `worker/` 目录提供 Cloudflare Worker `/token` 短期 ES256 JWT 签发端点与可选 `/artwork-proxy` 脚手架；私钥通过 `wrangler secret put MUSICKIT_PRIVATE_KEY` 注入，绝不入库。

## 许可

MIT License. 本项目为独立开源项目，与 Apple Inc. 无关。
