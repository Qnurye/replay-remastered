const appBrowsers = [
  [/MicroMessenger/i, 'WeChat', 'wechat'],
  [/XiaoHongShu|RedApp/i, 'Xiaohongshu', 'xhs'],
  [/Weibo/i, 'Weibo', 'weibo'],
  [/\b(?:Threads|Barcelona)\b/i, 'Threads', 'threads'],
  [/Instagram/i, 'Instagram', 'instagram'],
  [/FBAN|FBAV/i, 'Facebook', 'facebook'],
] as const;

export function embeddedBrowser(ua: string) {
  const match = appBrowsers.find(([pattern]) => pattern.test(ua));
  if (match) return { name: match[1], channel: match[2] };
  const appleView = /iPhone|iPad|iPod/i.test(ua) && /AppleWebKit/i.test(ua)
    && !/(?:Safari|CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|MQQBrowser|UCBrowser)\//i.test(ua);
  if (appleView || /; wv\)|\bWebView\b/i.test(ua)) return { name: 'WebView' as const };
}
