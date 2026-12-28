import { describe, expect, it } from 'vitest';
import { genreDesign } from '../genre-design';
import { genreTitle } from '../genre-title';
import { genreLabels } from '../i18n/listener-notes';
import type { ListeningGenre } from '../types';

const read = (name: string) => {
  const title = genreTitle(name);
  return title && [title.design.name, title.design.treatment, title.wide];
};

describe('leading genre lettering', () => {
  it.each([
    ['Classical', 'Classical', 'classical'],
    ['Hip-Hop/Rap', 'HIP HOP', 'hipHop'],
    ['R&B/Soul', 'R&B', 'soul'],
    ['K-Pop', 'K-POP', 'pop'],
    ['Cantopop/HK-Pop', 'CANTOPOP', 'cityPop'],
    ['Alternative', 'ALTERNATIVE', 'rock'],
    ['Techno', 'TECHNO', 'electronic'],
  ])('letters %s the way the identity page does', (name, mark, treatment) => {
    expect(read(name)).toEqual([mark, treatment, false]);
  });

  it.each([
    ['古典音乐', '古典音乐', 'classical'],
    ['古典音樂', '古典音樂', 'classical'],
    ['クラシック', 'クラシック', 'classical'],
    ['클래식', '클래식', 'classical'],
    ['氛围音乐', '氛围音乐', 'ambient'],
    ['氛圍音樂', '氛圍音樂', 'ambient'],
    ['アンビエント', 'アンビエント', 'ambient'],
    ['앰비언트', '앰비언트', 'ambient'],
    ['嘻哈/说唱', '嘻哈', 'hipHop'],
    ['ヒップホップ/ラップ', 'ヒップホップ', 'hipHop'],
    ['国语流行', '国语流行', 'cityPop'],
    ['韩国流行', '韩国流行', 'pop'],
  ])('keeps the local spelling of %s', (name, mark, treatment) => {
    expect(read(name)).toEqual([mark, treatment, true]);
  });

  it('keeps accents and the full name when a genre is more specific than its family', () => {
    expect(read('Clásica')).toEqual(['Clásica', 'classical', false]);
    expect(read('Classique')).toEqual(['Classique', 'classical', false]);
    expect(read('Classic Rock')).toEqual(['CLASSIC ROCK', 'rock', false]);
    expect(read('Pop/Rock')).toEqual(['POP/ROCK', 'rock', false]);
    expect(read('Ambient')).toEqual(['Ambient', 'ambient', false]);
  });

  it.each(['Contemporary Singer/Songwriter', 'Contemporary Jazz', 'Worldwide', '世界音乐', 'クラシッククロスオーバー', '其他', ''])(
    'leaves %j to the plain heading', name => expect(genreTitle(name)).toBeNull(),
  );

  it.each(Object.entries(genreLabels))('recognizes every %s genre label it can fit', (_, labels) => {
    for (const [key, label] of Object.entries(labels) as [ListeningGenre, string][]) {
      const title = genreTitle(label);
      if (!title) {
        expect(label).toMatch(/^[\p{Script=Latin} ]{13,}$/u);
        continue;
      }
      expect(title.design.treatment, label).toBe(genreDesign({ preference: key, subgenre: null })!.treatment);
      expect(title.glyphs.join('')).toBe(title.design.name);
    }
  });
});
