"""Literal Template and Lua dependencies for offline review plans."""
import re

CALL = re.compile(r'(?<!\{)\{\{(?!\{)(\s*)([^{}\n|]+?)(?=\s*(?:\||\}\}))')
LUA_TEMPLATE = re.compile(r"(\bexpandTemplate\s*\{\s*title\s*=\s*)(['\"])([^'\"]+)\2")
LUA_STRING = re.compile(r'"([^"\\]*(?:\\.[^"\\]*)*)"')


def active_wikitext(text, *, keep_positions=False):
    replacement = (lambda m: re.sub(r'[^\n]', ' ', m[0])) if keep_positions else ''
    return re.sub(r'<!--.*?-->|<(?:nowiki|pre|syntaxhighlight|source)\b[^>]*?/\s*>'
                  r'|<(nowiki|pre|syntaxhighlight|source)\b[^>]*>.*?</\1\s*>', replacement, text, flags=re.S | re.I)


def dependencies(text, *, source_id=None):
    """Return literal dependencies without treating displayed examples as calls."""
    if source_id == 'equipment-mapping-data':
        # catalog.cjs emits double-quoted strings. Adjacent table braces are not
        # transclusions, but individual string values still contain real Wiki calls.
        text = '\n'.join(m[1] for m in LUA_STRING.finditer(text) if '{{' in m[1])
    text = active_wikitext(text)
    result = set()
    for match in CALL.finditer(text):
        name = match[2].strip()
        if name.startswith('#invoke:'):
            result.add(('module', name.split(':', 1)[1].strip()))
        elif not (name.startswith('#') or name.startswith('padleft:') or name in ('PAGENAME', 'SUBPAGENAME', 'NAMESPACENUMBER', '!')):
            result.add(('template', re.sub(r'^(?:模板|Template):', '', name)))
    result.update(('module', name) for name in re.findall(r"mw\.loadData\(['\"](?:Module|模块):([^'\"]+)['\"]\)", text))
    result.update(('module', name) for name in re.findall(r"\brequire\s*(?:\(\s*)?['\"](?:Module|模块):([^'\"]+)['\"]", text))
    result.update(('template', m[3]) for m in LUA_TEMPLATE.finditer(text))
    return result
