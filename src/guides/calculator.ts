import { listeningAge } from '../lib/listening-age';

const language = document.documentElement.lang;
const english = language === 'en';
const traditional = language === 'zh-TW';
const output = document.querySelector('output')!;
const fields = document.querySelector<HTMLElement>('.fields')!;
const reportYear = Number(fields.dataset.year);
const inputs = [...fields.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')];
const decimal = new Intl.NumberFormat(language, { maximumFractionDigits: 1 });

function text(zh: string, tw: string, en: string) {
  return english ? en : traditional ? tw : zh;
}

const units = {
  day: text('天', '天', 'day'),
  hour: text('小时', '小時', 'hour'),
  minute: text('分钟', '分鐘', 'minute'),
};

function duration(value: number, unit: keyof typeof units) {
  const amount = value > 0 && value < 0.1 ? '< 0.1' : decimal.format(value);
  const suffix = english && amount !== '1' ? 's' : '';
  return `${amount}\u00a0${units[unit]}${suffix}`;
}

function show(headline: string, detail: string) {
  const title = document.createElement('strong');
  title.textContent = headline;
  const note = document.createElement('span');
  note.textContent = detail;
  output.replaceChildren(title, note);
}

function invalid(field: HTMLElement, message: string) {
  field.setAttribute('aria-invalid', 'true');
  output.textContent = message;
}

function wholeNumber(value: string) {
  const text = value.normalize('NFKC').trim();
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(text)) return null;
  const number = Number(text.replaceAll(',', ''));
  return Number.isSafeInteger(number) ? number : null;
}

function showTime() {
  const [minutesField, daysField] = inputs;
  const minutes = wholeNumber(minutesField.value);
  const days = wholeNumber(daysField.value);
  if (minutes === null) return invalid(minutesField, text(
    '请输入整数分钟数，例如 37895。', '請輸入整數分鐘數，例如 37895。', 'Enter whole minutes, for example 37895.',
  ));
  if (!days) return invalid(daysField, text(
    '统计天数至少为 1 天，请填整数。', '統計天數至少為 1 天，請填整數。', 'Enter a whole number of days, at least 1.',
  ));
  const parts = [
    [Math.floor(minutes / 1440), 'day'],
    [Math.floor(minutes / 60) % 24, 'hour'],
    [minutes % 60, 'minute'],
  ] as const;
  const total = parts.filter(([n, unit]) => n || (!minutes && unit === 'minute'))
    .map(([n, unit]) => duration(n, unit)).join(' ');
  const hours = duration(minutes / 60, 'hour');
  const daily = duration(minutes / days, 'minute');
  show(total, english ? `${hours} total, ${daily} per day` : `共 ${hours}，日均 ${daily}`);
}

function showAge() {
  const [field] = inputs;
  const values = field.value.normalize('NFKC').split(/[\s,、;]+/).filter(Boolean);
  if (values.some(text => !/^\d{4}$/.test(text) || +text < 1901 || +text > reportYear)) {
    return invalid(field, text(
      `请填 1901 至 ${reportYear} 年之间的四位数年份。`,
      `請填 1901 至 ${reportYear} 年之間的四位數年份。`,
      `Use four-digit years from 1901 to ${reportYear}.`,
    ));
  }
  const years = values.map(Number);
  const result = listeningAge(years, years.length, reportYear);
  if (result.listeningAge === null) return invalid(field, text(
    '请至少填五首歌的年份。', '請至少填五首歌的年份。', 'Enter years for at least five songs.',
  ));
  show(`${result.listeningAge} ${text('岁', '歲', 'years')}`, text(
    `${years.length} 首歌，平均发行于 ${result.birthYear} 年`,
    `${years.length} 首歌，平均發行於 ${result.birthYear} 年`,
    `${years.length} songs, average release year ${result.birthYear}`,
  ));
}

function calculate() {
  for (const field of inputs) field.removeAttribute('aria-invalid');
  if (!inputs[0].value.trim()) {
    output.textContent = inputs[0].id === 'years'
      ? text('同一首歌，听多少遍都只算一次。', '同一首歌，聽幾次都只算一次。', 'Each song counts once, no matter how often you played it.')
      : text('日均分钟数 = 听歌分钟数 ÷ 统计天数', '每日平均分鐘數 = 聆聽分鐘數 ÷ 統計天數', 'Daily average = minutes listened ÷ days in the period');
  } else if (inputs[0].id === 'years') showAge();
  else showTime();
}

fields.addEventListener('input', calculate);
document.getElementById('sample')!.addEventListener('click', () => {
  for (const field of inputs) field.value = field.placeholder || field.defaultValue;
  calculate();
});
document.getElementById('clear')!.addEventListener('click', () => {
  for (const field of inputs) field.value = field.defaultValue;
  calculate();
  inputs[0].focus();
});
calculate();
fields.hidden = false;
