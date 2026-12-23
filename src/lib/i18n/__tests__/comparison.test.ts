import { expect, it } from 'vitest';
import { comparisonRole } from '../comparison';
import { LOCALE_LIST, t } from '../index';

it.each(LOCALE_LIST)('distinguishes the two favorites without ranking numbers in $value', ({ value: locale }) => {
  expect(t('slide06.kickerCurrent', undefined, locale)).not.toMatch(/[{}0-9]/);
  expect(comparisonRole(locale, 'earlier')).not.toMatch(/[#0-9]/);
  expect(comparisonRole(locale, 'current')).not.toMatch(/[#0-9]/);
  expect(comparisonRole(locale, 'current')).not.toEqual(comparisonRole(locale, 'earlier'));
  expect(comparisonRole(locale, 'oldest')).not.toContain('#');
  expect(comparisonRole(locale, 'newest')).not.toEqual(comparisonRole(locale, 'oldest'));
});
