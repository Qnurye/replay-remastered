# Replay, Rewritten

用官方 Apple Music 年度数据，以专辑封面与色彩为主体重新讲述你的一年。所有统计与海报合成都在本机浏览器完成，项目独立开源，与 Apple 无关。

## 本地演示

```bash
pnpm install
pnpm run dev
```

打开 `http://127.0.0.1:5173`，无需 Apple Developer 凭据即可体验完整的 2026 示例报告。内置 3 位示例听众、4 种边界状态、音乐年龄与 A/B 面双封面、30 秒试听、1080×1920 双面分享海报，以及本机播放历史 CSV 与 ZIP 解析。

## 本地接入 Apple Music

公开标识符已写入 `worker/wrangler.toml` 与 `.env.example`。

| 字段 | 值 |
| --- | --- |
| Media ID | `media.com.qnurye.replayweb` |
| Key ID | `H4YTKRV6SU` |
| Team ID | `H85ZAMH38N` |

本地联调时通过 1Password CLI 将 `.p8` 私钥注入内存并启动 `/token` 服务，私钥不入库。

```bash
cp .env.example .env.local
op run --env-file=.env.local -- pnpm run token-server
```

另开终端启用真实 MusicKit 模式启动前端。Vite 会将 `/token` 与 `/artwork-proxy` 代理到 `127.0.0.1:8787`。

```bash
VITE_ENABLE_LIVE_MUSICKIT=true pnpm run dev
```

## Day 0 接口验证

```bash
op run --env-file=.env.local -- pnpm run day0
```

若已通过页面 MusicKit 授权取得 `Music-User-Token`，可附带环境变量一次验证 `/v1/me/music-summaries` 全部 6 项检查。

```bash
APPLE_MUSIC_USER_TOKEN="<your-music-user-token>" op run --env-file=.env.local -- pnpm run day0
```

## 验证命令

```bash
pnpm run check
pnpm test
pnpm run build
```

## 隐私与架构

- 统计计算与 9:16 海报合成都在浏览器本机完成。
- `Music-User-Token` 只留在页面内存，不写入 `localStorage`、`sessionStorage` 或 Cookie，刷新即清空。
- 隐私导出包中的 `Apple Music - Play History Daily Tracks.csv` 或 ZIP 在浏览器后台线程中本机解析，文件不离开设备。
- `worker/` 目录提供 Cloudflare Worker `/token` 短期 ES256 JWT 签发端点与可选 `/artwork-proxy`，私钥仅通过 `wrangler secret put MUSICKIT_PRIVATE_KEY` 注入。

## 许可

MIT License. 本项目为独立开源项目，与 Apple Inc. 无关。
