from functools import cache
from pathlib import Path
import json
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
    return set(re.findall(r'[\u1100-\u11ff\u3000-\u31ff\u3400-\u9fff\uac00-\ud7af\uf900-\ufaff\uff01-\uffef\U00020000-\U000323af]', text))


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
    options.desubroutinize = family.startswith(('Replay Catalog ', 'Replay Extended '))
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
    local = "local('Noto Sans TC'), local('NotoSansTC-Regular'), " if family == 'Replay Text TC' and source_path.suffix == '.otf' else ''
    register_face(family, weight, f'./{path.name}', ranges or unicode_ranges(glyphs), style, local)
    print(target, len(glyphs), path.stat().st_size, flush=True)


def register_face(family, weight, url, ranges, style='normal', local=''):
    declarations.append(f"""@font-face {{
  font-family: '{family}';
  font-style: {style};
  font-display: swap;
  font-weight: {weight};
  src: {local}url('{url}') format('woff2');
  unicode-range: {ranges};
}}""")


def register_serif_seed(region, characters, trigger_range):
    name = f'catalog-serif-{region}'
    code = region.upper()
    write(source / f'NotoSerifCJK{region}-Regular.otf', name, characters, f'Replay Catalog Serif {code}', ranges=trigger_range)
    register_face(f'Replay Display {code}', 400, f'./{name}.woff2', unicode_ranges(map(ord, characters)))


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


@cache
def catalog_faces(package, weight):
    ranges = json.loads((fontsource / package / 'unicode.json').read_text())
    faces = {}
    for key, span in ranges.items():
        if not key.startswith('['):
            continue
        number = key.strip('[]')
        path = fontsource / package / 'files' / f'{package}-{number}-{weight}-normal.woff2'
        declared = set()
        for first, last in re.findall(r'U\+([0-9A-F]+)(?:-([0-9A-F]+))?', span, re.I):
            declared.update(range(int(first, 16), int(last or first, 16) + 1))
        with TTFont(path) as font:
            points = declared.intersection(font.getBestCmap())
        if points:
            faces[path.relative_to(fontsource.parent).as_posix()] = points
    return faces


def fontsource_characters(package, weight):
    return {chr(point) for points in catalog_faces(package, weight).values() for point in points}


def traditional_catalog():
    other_core = set('䲳彦焿牤繊')
    taiwanese = set('㧒㧳㾪䆀䉔䘼䩉䫀䫌丩僫刣剾勥捒揬搙搝摕撆撨橂漛焿熻眗胿膎軁')
    indicators = other_core | taiwanese
    for file, pattern in [('catalog-forms', 'traditionalForms'), ('catalog-language', 'regionalForms')]:
        text = (root / f'src/lib/i18n/{file}.ts').read_text()
        indicators.update(text.split(f'{pattern} = /[', 1)[1].split(']', 1)[0])
    return indicators


def big5_ideographs():
    characters = set()
    for codec in ('big5', 'cp950', 'big5hkscs'):
        for lead in range(0x81, 0xff):
            for trail in (*range(0x40, 0x7f), *range(0xa1, 0xff)):
                char = bytes((lead, trail)).decode(codec, 'ignore')
                if re.fullmatch(r'[\u3400-\u9fff\uf900-\ufaff\U00020000-\U000323af]', char):
                    characters.add(char)
    return characters


def make_catalog(region, role, filename, family, package, weight, characters, size=256):
    folder = f'catalog-{region}'
    (output / folder).mkdir(exist_ok=True)
    faces = {}
    for url, points in catalog_faces(package, weight).items():
        if region == 'sc':
            points = {point for point in points if chr(point) in characters}
        if points:
            register_face(family, weight, url, unicode_ranges(points))
            faces[url] = points
    missing = sorted(characters - fontsource_characters(package, weight))
    for index in range(0, len(missing), size):
        target = f'{folder}/{role}-{index // size:02d}'
        batch = missing[index:index + size]
        write(source / filename, target, batch, family, weight=weight)
        faces[f'../{target}.woff2'] = set(map(ord, batch))
    return faces


def make_traditional_catalogs(primary, sc_serif):
    characters = big5_ideographs() - primary
    for role, filename, family, package, weight in [
        ('regular', 'NotoSansCJKtc-Regular.otf', 'Replay Extended TC', 'noto-sans-tc', 400),
        ('black', 'NotoSansCJKtc-Black.otf', 'Replay Extended Black TC', 'noto-sans-tc', 900),
        ('serif', 'NotoSerifCJKtc-Regular.otf', 'Replay Extended Serif TC', 'noto-serif-tc', 400),
    ]:
        faces = make_catalog('tc', role, filename, family, package, weight, characters)
        if role == 'serif':
            covered = set(map(ord, primary)).union(*faces.values())
            for url, points in sc_serif.items():
                if extra := points - covered:
                    register_face(family, weight, url, unicode_ranges(extra))
        finish_sheet(f'catalog-tc/{role}')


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
                    'slide04.countUnit', 'slide05.ageUnit', 'slide06.unitYears',
                    'chapter.composers') - palette
    controls = extract('landing.connect', 'landing.openMine', 'landing.loading', 'landing.importHistory',
                       'landing.private', 'common.sessionSaved', 'common.signOut')
    titles = extract('.title', '.kicker', '.slogan', '.topSong', '.secondSong', '.thirdSong', '.nthSong',
                     '.age', '.span', '.years', '.most', '.least', '.heading')
    poster_stats = extract('poster.personalTitle', 'poster.ageValue', 'poster.artistUnit', 'poster.chartSong',
                           'slide01.heroUnit', 'slide01.heroSingleUnit') | cjk(localized['listening-copy'] + ('월' if region == 'kr' else '月'))
    poster_headings = poster_stats | extract('pulse.peak', 'pulse.monthlyTitle', 'clock.peak', 'seasons.',
                                            'chapter.top-songs', 'chapter.composers', 'slide08.kicker',
                                            'chapter.genre-map', 'chapter.year-pulse', 'chapter.listening-clock')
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
    bold_titles = cjk(localized['listener-titles']) | extract('slide01.mood', 'slide01.shelf', 'slide01.hero', 'slide05.ageUnit', 'chapter.year-pulse')
    body = f'Replay Text {region.upper()}'
    display = f'Replay Display {region.upper()}'
    write(sans, f'sans-{region}-start', controls, body)
    write(sans, f'sans-{region}', text - controls, body)
    write(serif, f'serif-{region}-ribbon', palette, display)
    write(serif, f'serif-{region}-stats', units, display)
    write(serif, f'serif-{region}', titles - palette - units, display)
    if region == 'sc':
        write(serif, 'serif-sc-copy', text - titles - palette - units, display)
    punctuation = set('、。〃〈〉《》「」『』【】〔〕〖〗〘〙〚〛〜〝〞〟〰〽！＂＃％＆＇（）＊，－．／：；？＠［＼］＿｛｝｟｠｡｢｣､･～・')
    name_variants = set('𠮷﨑神福塚')
    primary = (text if region == 'sc' else titles) | palette | units
    write(serif, f'serif-{region}-supplement', (punctuation | name_variants) - primary, display)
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
unified = set(map(chr, range(0x4e00, 0xa000)))
gb2312 = {char for char in unified if char.encode('gb2312', 'ignore')}
sc_extra = gb2312 - fontsource_characters('noto-serif-sc', 400)
register_serif_seed('sc', sc_extra, 'U+4E00-9FFF')
common_tc = (fontsource_characters('noto-sans-tc', 400) & fontsource_characters('noto-sans-tc', 900)
             & fontsource_characters('noto-serif-tc', 400))
tc_extra = traditional_catalog() - common_tc
with TTFont(source / 'NotoSansCJKtc-Regular.otf') as tc_font:
    dialects = tc_extra - set(map(chr, tc_font.getBestCmap()))
tc_extra -= dialects
write(source / 'PlangothicP1-Regular.ttf', 'dialects-tc', dialects, 'Replay Text TC')
register_face('Replay Dialects TC', 400, './dialects-tc.woff2', unicode_ranges(map(ord, dialects)))
write(source / 'NotoSansCJKtc-Regular.otf', 'catalog-tc', (works | tc_extra) - interface_chars['tc'], 'Replay Catalog TC', ranges=catalog_ranges)
register_serif_seed('tc', tc_extra, catalog_ranges)
write(source / 'NotoSansCJKtc-Black.otf', 'catalog-black-tc', tc_extra, 'Replay Catalog Black TC', ranges=catalog_ranges, weight=900)
write(source / 'NotoSansCJKsc-Regular.otf', 'signs', '№ℓ→↗↔←↑↓↖↘↙≈≥≤≠∞−×÷♩♪♫♬♭♮♯★☆♥♡▶◀', 'Replay Signs')
write(source / 'NotoSans-Regular.ttf', 'phonogram', '℗', 'Replay Signs')
write(instrument / 'instrument-serif-latin-400-italic.woff2', 'imprint', 'Replay ’0123456789 Remastered AB', 'Replay Imprint', 'italic')
finish_sheet('subsets')
sc_serif = make_catalog('sc', 'serif', 'NotoSerifCJKsc-Regular.otf', 'Replay Extended Serif SC', 'noto-serif-sc', 400, unified - sc_extra, 208)
finish_sheet('catalog-sc/serif')
sc_serif['../catalog-serif-sc.woff2'] = set(map(ord, sc_extra))
make_traditional_catalogs(tc_extra | dialects, sc_serif)
