"""Convert native formatting and the Reader's effect markup to plain styled runs."""
import difflib
import re

from tools.equipment.native import parameter
from tools.publish import require

COLOR = {'orange': 'o', 'gold': 'g', 'legendary_orange': 'g', 'legendary orange': 'g', 'red': 'r', 'white': 'w',
         'blue': 'b', 'light_blue': 'b', 'yellow': 'y'}
CORE = {'ui_player_offense': '\ue001', 'ui_player_defense': '\ue002', 'ui_player_utility': '\ue003'}
TAG = re.compile(r'<[^<>\n]*>')
NUM = re.compile(r'(?<![\d%A-Za-z.])[-+]?\d[\d,]*(?:\.\d+)?%?|(?<=[\d%])\d[\d,]*(?:\.\d+)?%?')


def flatten(rich):
    """(字符, 颜色) 序列。未知标记按普通文字颜色处理，不输出标记本身。"""
    out, stack, pos = [], [], 0
    rich = (rich or '').replace('\r', '')
    for m in TAG.finditer(rich):
        out += [(c, stack[-1] if stack else '') for c in rich[pos:m.start()]]
        tag = m.group()
        low = tag.lower()
        if low.startswith('</'):
            if stack:
                stack.pop()
        elif low.startswith('<br'):
            out.append(('\n', ''))
        elif low.startswith('<img'):
            for key, ch in CORE.items():
                if key in low:
                    out.append((ch, ''))
        elif low.startswith('<color'):
            name = re.sub(r'[”“"\'<>=]|color|name', '', low).strip()
            stack.append(COLOR.get(name, ''))
        pos = m.end()
    out += [(c, stack[-1] if stack else '') for c in rich[pos:]]
    # 归并空白：段间最多一个空行，去掉行首尾空格
    text = ''.join(c for c, _ in out)
    keep = [True] * len(out)
    for m in re.finditer(r'[ \u3000]*\n[ \u3000\n]*', text):
        body = m.group()
        n = 2 if body.count('\n') > 1 else 1
        for i in range(m.start(), m.end()):
            keep[i] = False
        for i in range(m.start(), m.end()):
            if text[i] == '\n' and n:
                keep[i] = True
                n -= 1
    out = [x for x, k in zip(out, keep) if k]
    while out and out[0][0].isspace():
        out.pop(0)
    while out and out[-1][0].isspace():
        out.pop()
    # 连续空格合并
    res = []
    for ch, col in out:
        if ch == ' ' and res and res[-1][0] in ' \n':
            continue
        res.append((ch, col))
    return res


def tokens(flat):
    text = ''.join(c for c, _ in flat)
    out, pos = [], 0
    for m in NUM.finditer(text):
        if m.start() > pos:
            out.append(('s', flat[pos:m.start()]))
        out.append(('n', flat[m.start():m.end()]))
        pos = m.end()
    if pos < len(flat):
        out.append(('s', flat[pos:]))
    return out


def runs(chars):
    out = []
    for ch, col in chars:
        if out and out[-1][1] == col:
            out[-1][0] += ch
        else:
            out.append([ch, col])
    return out


def native(row, source):
    """Combat owns the default values. Localized placeholders map to native attributes by UID."""
    values = {entry['uid'].upper(): str(entry['value']) for entry in source['params'] if entry.get('uid')}
    params = row['parameters']
    token = re.compile(r'\{(\d+)\}')
    template = source['tooltip']
    require(set(token.findall(template)) == params.keys(), 'Inconsistent PvE talent parameters')

    def render(text, overrides):
        keys = set(token.findall(text))
        require(overrides.keys() <= keys <= params.keys(), 'Inconsistent PvP talent parameters')

        def substitute(match):
            index = match[1]
            spec = params[index]
            raw = overrides.get(index, values[spec['uid']])
            return parameter(dict(spec, raw=raw))
        return token.sub(substitute, text)

    pvp = row.get('pvp', {})
    return [render(template, {}), render(pvp.get('text', template), pvp.get('overrides', {}))]


def reader(text):
    icons = dict(zip(('red', 'blue', 'yellow'), CORE.values()))
    text = re.sub(r'\{\{TD2图标\|类别=state\|键=(red|blue|yellow)\}\}', lambda m: icons[m[1]], text)
    while True:
        text, count = re.subn(r'\{\{TD2文字\|色=(\w+)\|文=([^{}]*)\}\}', r'<color name="\1">\2</color>', text)
        if not count:
            break
    require('{{' not in text and '}}' not in text, 'Unsupported Reader talent markup: ' + text[:100])
    return text


def differences(before, after):
    """Compare numbers by position, aligning surrounding phrases when a clause was added."""
    def values(parts):
        return [re.sub(r'\s+', '', ''.join(c for c, _ in run)).lstrip('+') for _, run in parts]

    a, b = values(before), values(after)
    left = [a[i] for i, (kind, _) in enumerate(before) if kind == 'n']
    right = [i for i, (kind, _) in enumerate(after) if kind == 'n']
    if len(left) == len(right):
        return {i for v, i in zip(left, right) if v != b[i]}
    ops = difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes()
    return {i for op, _, _, start, end in ops if op != 'equal' for i in range(start, end)} & set(right)


def segments(text, base=None):
    parts = tokens(flatten(text))
    changed = differences(tokens(flatten(base)), parts) if base is not None else set()
    result = []
    for i, (kind, run) in enumerate(parts):
        if base is not None:
            run = [(ch, 'o' if color == 'g' else color) for ch, color in run]
        if kind == 's':
            result.extend(runs(run))
        else:
            color = 'g' if i in changed else next((color for _, color in run if color), '')
            result.append([''.join(ch for ch, _ in run), color])
    return result
