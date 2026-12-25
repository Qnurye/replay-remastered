from pathlib import Path
import re
import sys

from fontTools import subset
from fontTools.ttLib import TTFont

root = Path(__file__).resolve().parents[1]
source = Path(sys.argv[1])
output = root / 'src/lib/styles/fonts'
output.mkdir(exist_ok=True)
fontsource = root / 'node_modules/@fontsource'
instrument = fontsource / 'instrument-serif/files'
locales = {'zh': 'sc', 'zh-TW': 'tc', 'ja': 'jp', 'ko': 'kr'}
messages = (root / 'src/lib/i18n/messages.ts').read_text()
translations = list((root / 'src/lib/i18n').glob('*.ts'))
declarations = []


def cjk(text):
    return set(re.findall(r'[\u1100-\u11ff\u3000-\u31ff\u3400-\u9fff\uac00-\ud7af\uf900-\ufaff\uff01-\uffef]', text))


def unicode_ranges(points):
    runs = []
    for point in sorted(points):
        if runs and runs[-1][1] + 1 == point:
            runs[-1][1] = point
        else:
            runs.append([point, point])
    return ','.join(f'U+{a:X}' if a == b else f'U+{a:X}-{b:X}' for a, b in runs)


def write(source_path, target, chars, family, style='normal', ranges=None, weight=400):
    font = TTFont(source_path, recalcTimestamp=False)
    options = subset.Options()
    options.hinting = False
    options.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14]
    options.layout_features = ['ccmp', 'kern', 'locl', 'liga', 'mark', 'mkmk', 'clig', 'rlig', 'calt', 'tnum', 'lnum', 'pnum']
    cutter = subset.Subsetter(options=options)
    cutter.populate(text=''.join(sorted(set(chars))))
    cutter.subset(font)
    font.flavor = 'woff2'
    path = output / (target + '.woff2')
    font.save(path)
    glyphs = font.getBestCmap()
    missing = set(chars) - {chr(point) for point in glyphs}
    if missing:
        raise ValueError(f'{target} lacks {"".join(sorted(missing))}')
    local = "local('Noto Sans TC'), local('NotoSansTC-Regular'), " if family in ('Replay Text TC', 'Replay Catalog TC') else ''
    declarations.append(f"""@font-face {{
  font-family: '{family}';
  font-style: {style};
  font-display: swap;
  font-weight: {weight};
  src: {local}url('./{path.name}') format('woff2');
  unicode-range: {ranges or unicode_ranges(glyphs)};
}}""")
    print(target, len(glyphs), path.stat().st_size, flush=True)


def finish_sheet(name):
    (output / f'{name}.css').write_text('\n\n'.join(declarations) + '\n')
    declarations.clear()


def make_latin(package, family, weights):
    common = set(map(chr, range(32, 127))) | set('\u00a0¡ª«°º»¿ÀÁÂÇÉ×Úàáâçèéêíîñóôùúûüœ–‘’“”…−')
    for weight in weights:
        name = f'{package}-latin-{weight}-normal'
        path = fontsource / package / 'files' / f'{name}.woff2'
        with TTFont(path) as font:
            chars = set(map(chr, font.getBestCmap()))
        write(path, name, chars & common, family, weight=weight)
        write(path, f'{name}-extra', chars - common, family, weight=weight)


def make_cjk(locale, region):
    key = f"'{locale}'" if '-' in locale else locale
    entries = messages.split(f'\n  {key}: {{\n', 1)[1].split('\n  },', 1)[0].splitlines()
    entries += (root / 'src/lib/i18n/report' / f'{locale}.ts').read_text().splitlines()
    localized = {p.stem: ''.join(re.findall(rf'^  {key}: .*(?:\n    .*|\n  \}},)*', p.read_text(), re.M))
                 for p in translations}

    def extract(*parts):
        return cjk(''.join(line for line in entries if any(part in line for part in parts)))

    headings = extract('landing.questionFallback')
    palette = extract('slide01.mood', 'slide01.shelf', 'slide01.hero') - headings
    units = extract('slide02.topSong', 'slide02.secondSong', 'slide02.thirdSong', 'slide02.nthSong',
                    'slide03.loopUnit', 'slide04.countUnit', 'slide05.ageUnit', 'slide06.unitYears',
                    'chapter.composers') - palette
    controls = extract('landing.connect', 'landing.openMine', 'landing.loading', 'landing.importHistory',
                       'landing.private', 'common.sessionSaved', 'common.signOut')
    titles = extract('.title', '.kicker', '.slogan', '.topSong', '.secondSong', '.thirdSong', '.nthSong',
                     '.age', '.span', '.years', '.most', '.least', '.heading')
    poster_stats = extract('poster.personalTitle', 'poster.ageValue', 'poster.artistUnit', 'poster.chartSong',
                           'slide01.heroUnit', 'slide01.heroSingleUnit') | cjk(localized['listening-copy'] + ('월' if region == 'kr' else '月'))
    poster_headings = poster_stats | extract('pulse.peak', 'pulse.monthlyTitle', 'clock.peak', 'seasons.',
                                            'chapter.top-songs', 'chapter.composers', 'slide08.kicker',
                                            'chapter.genre-map', 'chapter.listening-clock')
    titles |= poster_headings
    genres = (root / 'src/lib/i18n/listener-notes.ts').read_text().split('export const genreLabels = {', 1)[1]
    genre_names = genres.split(f'\n  {key}: {{', 1)[1].split('\n  },', 1)[0]
    titles |= cjk(genre_names)
    if region in ('sc', 'tc'):
        titles |= cjk('醉酒')
    titles |= cjk(localized['listener-titles'] + localized['report-entry'] + '年月日次首张張岁歲面曲最听聽常')
    text = titles | cjk(''.join(localized.values()) + ''.join(entries) + '简体中文繁體中文日本語한국어年月日次首张張岁歲面曲')
    sans = source / f'NotoSansCJK{region}-Regular.otf'
    serif = source / f'NotoSerifCJK{region}-Regular.otf'
    black = source / f'NotoSansCJK{region}-Black.otf'
    bold_titles = cjk(localized['listener-titles']) | extract('slide01.mood', 'slide01.shelf', 'slide01.hero', 'slide05.ageUnit')
    body = f'Replay Text {region.upper()}'
    display = f'Replay Display {region.upper()}'
    write(sans, f'sans-{region}-start', controls, body)
    write(sans, f'sans-{region}', text - controls, body)
    write(serif, f'serif-{region}-ribbon', palette, display)
    write(serif, f'serif-{region}-stats', units, display)
    write(serif, f'serif-{region}', titles - palette - units, display)
    write(black, f'black-{region}-start', headings, f'Replay Black {region.upper()}', weight=900)
    write(black, f'black-{region}', bold_titles - headings, f'Replay Black {region.upper()}', weight=900)
    write(black, f'black-{region}-poster', poster_headings - bold_titles - headings, f'Replay Black {region.upper()}', weight=900)
    return text


make_latin('ibm-plex-mono', 'IBM Plex Mono', [400, 500])
finish_sheet('mono')
make_latin('inter', 'Inter', [400, 500, 600, 900])
make_latin('ibm-plex-sans', 'IBM Plex Sans', [400, 500])
make_latin('instrument-serif', 'Instrument Serif', [400])

interface_chars = {code: make_cjk(language, code) for language, code in locales.items()}

demo = root / 'src/lib/demo'
works = cjk((demo / 'datasets.ts').read_text() + (demo / 'meta.ts').read_text() + (demo / 'genre-samples.ts').read_text())
catalog_ranges = 'U+1100-11FF,U+2E80-9FFF,U+A960-A97F,U+AC00-D7FF,U+F900-FAFF,U+FE30-FE4F,U+FF01-FFEF,U+20000-323AF'
write(source / 'NotoSansCJKsc-Regular.otf', 'catalog', works, 'Replay Catalog', ranges=catalog_ranges)
write(source / 'NotoSansCJKtc-Regular.otf', 'catalog-tc', works - interface_chars['tc'], 'Replay Catalog TC', ranges=catalog_ranges)
write(source / 'NotoSansCJKsc-Regular.otf', 'signs', '№ℓ→↗↔←↑↓↖↘↙≈≥≤≠∞−×÷♩♪♫♬♭♮♯★☆♥♡▶◀', 'Replay Signs')
write(source / 'NotoSans-Regular.ttf', 'phonogram', '℗', 'Replay Signs')
write(instrument / 'instrument-serif-latin-400-italic.woff2', 'imprint', 'Replay ’0123456789 Remastered AB', 'Replay Imprint', 'italic')
finish_sheet('subsets')
