import { prepareCanvasFonts } from './canvas-fonts';
import { titleCharacters, titleOffset, titleSerif } from './title-serif';

export function alignSerifTitle(text: string) {
  return (node: HTMLElement) => {
    const characters = titleCharacters(text);
    if (!characters) return;
    const family = getComputedStyle(node).fontFamily;
    if (!family.includes('Replay Display ')) return;
    const canvas = document.createElement('canvas');
    canvas.lang = node.closest('[lang]')?.getAttribute('lang') || document.documentElement.lang;
    const context = canvas.getContext('2d');
    if (!context) return;
    const { fontFamily, translate } = node.style;
    let active = true;
    const refresh = () => {
      if (!active) return;
      const face = titleSerif(family, text);
      const offset = titleOffset(context, face);
      node.style.fontFamily = face.family;
      node.style.translate = offset ? `0 ${offset}em` : translate;
    };
    refresh();
    const runs = new Map([['64px ' + family, characters]]);
    void prepareCanvasFonts(context, runs, refresh).then(refresh);
    return () => {
      active = false;
      node.style.fontFamily = fontFamily;
      node.style.translate = translate;
    };
  };
}
