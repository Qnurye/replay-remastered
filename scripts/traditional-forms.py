from pathlib import Path
import sys
from zipfile import ZipFile

root = Path(__file__).resolve().parents[1]


def entries(archive, table, key):
    with archive.open(f'Unihan_{table}.txt') as source:
        for line in source:
            if not line.startswith(b'U+'):
                continue
            code, field, value = line.decode().strip().split('\t')
            if field == key:
                yield code, value


with ZipFile(sys.argv[1]) as archive:
    variants = {code for code, forms in entries(archive, 'Variants', 'kSimplifiedVariant') if code not in forms.split()}
    regions = {code: set(value[1:]) for code, value in entries(archive, 'IRGSources', 'kIICore')}

traditional = {code for code in variants if regions.get(code, set()) & set('THM')}
japanese = {code for code, tags in regions.items() if 'J' in tags and not tags & set('GTHM')}


def pattern(name, codes):
    characters = ''.join(sorted(chr(int(code[2:], 16)) for code in codes))
    return f'export const {name} = /[{characters}]/u;\n'


target = root / 'src/lib/i18n/catalog-forms.ts'
target.write_text(pattern('traditionalForms', traditional) + pattern('japaneseForms', japanese))
