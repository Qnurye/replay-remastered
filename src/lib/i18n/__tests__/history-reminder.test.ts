import { expect, it } from 'vitest';
import { historyReminder } from '../history-reminder';
import { LOCALE_LIST } from '../index';

it.each(LOCALE_LIST)('offers a seven day reminder and explains how to confirm it in $value', ({ value: locale }) => {
  const { guidance, ...labels } = historyReminder[locale];
  const steps = guidance('WHEN');
  for (const text of [...Object.values(labels), steps]) {
    expect(text.trim()).toBeTruthy();
    expect(text).not.toContain(String.fromCodePoint(183));
    expect(text).not.toMatch(/—|https?:/);
  }
  expect(labels.action).toContain('7');
  expect(steps).toContain('WHEN');
  expect(steps).toContain('Safari');
  expect(labels.failed).not.toBe(steps);
  expect(labels.eventTitle).toContain('Apple');
  expect(labels.returnToReplay).toContain('ZIP');
});

it('names the reminder in Chinese', () => {
  expect(historyReminder.zh.action).toBe('已申请？7 天后提醒我');
  expect(historyReminder['zh-TW'].action).toBe('已申請？7 天後提醒我');
});
