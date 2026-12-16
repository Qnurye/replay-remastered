# Replay, Rewritten

用同一份官方 Apple Music 年度数据，以专辑封面与颜色为主体重新讲述你的一年。纯网页、开源、本地计算，与 Apple 无关。

## 本地运行

```bash
pnpm install
pnpm run dev
```

打开浏览器访问 `http://127.0.0.1:5173`，无需 Apple Developer 凭据即可体验完整的 2026 示例报告（3 类听众画像、4 类边缘状态、30 秒试听、1080×1920 分享图合成与 Tier B 隐私导出 CSV 本地解析）。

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
- `worker/` 目录提供 Cloudflare Worker `/token` 短期 ES256 JWT 签发端点与可选 `/artwork-proxy` 脚手架；若需自行接入真实 Apple Music 账号，需使用你自己的 Apple Developer 账号与 MusicKit 私钥（通过 Worker secret 注入，勿提交私钥入库）。

## 许可

MIT License. 本项目为独立开源项目，与 Apple Inc. 无关。
