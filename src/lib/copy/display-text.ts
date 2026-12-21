export function sanitizeDisplayText(text: string): string {
  return text
    .replace(/[#*0-9]\uFE0F?\u20E3|(?![\u2669-\u266F])[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\u200D\u20E3\uFE0E\uFE0F\u{E0020}-\u{E007F}]/gu, '')
    .replace(/\s+/gu, ' ')
    .trim();
}
