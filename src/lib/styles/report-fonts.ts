import { catalogLabel } from '../copy/display-text';
import { usesHeavyType } from '../genre-design';
import { genreTitle } from '../genre-title';
import type { Locale } from '../i18n';
import { catalogLang } from '../i18n/catalog-language';
import { resolveSides } from '../report-tracks';
import type { ReplayReport } from '../types';
import { prepareCanvasFonts } from './canvas-fonts';
import { fontFamilies } from './font-stacks';
import { titleCharacters } from './title-serif';

export function warmReportTitles(report: ReplayReport, locale: Locale, heavy: boolean) {
  if (locale === 'ja' || locale === 'ko') return;
  const runs = new Map<string, string>();
  function add(title: string, language: Locale) {
    const characters = titleCharacters(title);
    if (!characters) return;
    const font = '64px ' + fontFamilies(language, 'catalog').display;
    runs.set(font, (runs.get(font) ?? '') + characters);
  }

  if (!heavy && report.slides.includes('top-song')) {
    const song = resolveSides(report.portrait).a;
    const language = catalogLang(locale, song.name, song.artistName) ? 'zh-TW' : locale;
    add(report.portrait.lead.tripleFirst ? song.artistName : song.name, language);
  }
  const genre = report.library.territories.groups[0]?.name;
  if (genre && report.slides.includes('genre-map')) {
    const name = catalogLabel(genre);
    const lettering = genreTitle(name);
    const useHeavy = lettering ? usesHeavyType(lettering.design) : heavy;
    if (!useHeavy) add(lettering?.design.name ?? name, locale);
  }
  if (!runs.size) return;
  const context = document.createElement('canvas').getContext('2d');
  if (context) void prepareCanvasFonts(context, runs);
}
