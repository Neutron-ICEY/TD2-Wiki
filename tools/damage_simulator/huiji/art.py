"""Pack native inventory renders and sprite cells without resampling their pixels."""
from collections import defaultdict
from io import BytesIO
from pathlib import Path
from PIL import Image


def png(image):
    output = BytesIO()
    image.save(output, format='PNG')
    return output.getvalue()


def prepare(preview, manifest, entries):
    indexed = {e['source']: e['title'][5:] for e in entries if e['kind'] == 'assets'}
    paths = {p for k, group in manifest.items() if k not in ('artFit', 'armorPicker', 'weaponEn')
             for p in group.values() if p}
    paths.update(row['icon'] for group in manifest['armorPicker'] for row in group['rows'] if row['icon'])
    names = {p: indexed[p] for p in sorted(paths & indexed.keys())}
    sheets, additions, groups = {}, {}, defaultdict(list)
    for p in sorted(paths - indexed.keys()):
        file = preview / p
        if not file.is_file() or not file.resolve().is_relative_to(preview.resolve()):
            raise ValueError('Missing simulator artwork: ' + p)
        if p in manifest['ui'].values():
            label = ''.join(s.capitalize() for s in file.stem.replace('_', '-').split('-') if s)
            name = 'TD2-UI-DamageSimulator' + label + '-Icon.png'
            names[p] = name
            if name in additions:
                raise ValueError('Duplicate UI file: ' + name)
            additions[name] = file.read_bytes()
        else:
            group = file.parent.name.capitalize() if p.startswith('resources/game/current/images/') else 'Talents'
            groups[group].append(p)
    for group, sources in sorted(groups.items()):
        number = x = y = row_height = 0
        sheet = Image.new('RGBA', (2048, 2048))
        def name():
            return f'TD2-UI-DamageSimulator{group}Atlas{number + 1}-Icon.png'
        for p in sources:
            with Image.open(preview / p) as original:
                cell = original.convert('RGBA')
            w, h = cell.size
            if max(w, h) > 2048:
                raise ValueError('Oversized sprite: ' + p)
            if x + w > 2048:
                x, y, row_height = 0, y + row_height, 0
            if y + h > 2048:
                additions[name()] = png(sheet)
                number += 1
                x = y = row_height = 0
                sheet = Image.new('RGBA', (2048, 2048))
            sheet.paste(cell, (x, y))
            sheets[p] = [name(), x, y, w, h]
            x += w
            row_height = max(row_height, h)
        additions[name()] = png(sheet)
    return {'files': names, 'cells': sheets}, additions
