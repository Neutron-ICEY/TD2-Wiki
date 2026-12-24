"""Measure expanded topic pages with the local Lua 5.1 boundary and an actual static preview."""
import argparse
from datetime import datetime, timezone
import gc
import json
from pathlib import Path
from time import process_time

from tools.brand_sets.production import reader_styles
from tools.equipment.lua import LuaBoundary
from tools.equipment.wikitext import WikiSubset
from tools.frontend_review import topic_styles
from tools.identity import ROOT, registry

MIB = 1024 * 1024
ARTICLE = 2 * MIB
LUA = 50 * MIB
WARN_AT = .70


class Meter(WikiSubset):
    def __init__(self, title, today, limit):
        super().__init__(ROOT, page_title=title, today=today)
        self.template_bytes = 0
        self.invoke_bytes = 0
        self.cpu = 0
        self.lua_boundary = InstrumentedLua(self, max_memory=limit)
        self.lua_boundary.lua.execute("""
            peak = 0
            debug.sethook(function()
                peak = math.max(peak, collectgarbage('count') * 1024)
            end, '', 2000)
        """)

    def template(self, name, params):
        text = super().template(name, params)
        self.template_bytes += len(text.encode())
        return text


class InstrumentedLua(LuaBoundary):
    def invoke(self, *args, **kwargs):
        start = process_time()
        text = super().invoke(*args, **kwargs)
        self.reader.cpu += process_time() - start
        self.reader.invoke_bytes += len(text.encode())
        return text


def measure(row, entries, preview, today, limit=LUA):
    raw = (ROOT / row['source']).read_text('utf8')
    view = Meter(row['title'], today, limit)
    expanded = view.expand(raw, {})
    runtime = view.lua_boundary.lua
    runtime.execute('debug.sethook()')
    end = runtime.get_memory_used(total=True)
    sample = max(end, int(runtime.globals().peak))
    body, css = topic_styles(expanded, entries)
    html = (preview / (row['id'] + '.html')).read_bytes()
    if b'{{#invoke:' in html or not html:
        raise ValueError('Unrendered preview ' + row['id'])
    # Huiji #html is outside WikiSubset. Budget the CSS both inside its shell and as a return value.
    envelope = view.template_bytes + view.invoke_bytes + 2 * len(css.encode())
    result = dict(id=row['id'], title=row['title'], source_bytes=len(raw.encode()), expanded_bytes=len(expanded.encode()),
                  body_bytes=len(body.encode()), css_bytes=len(css.encode()), html_bytes=len(html),
                  templates_bytes=view.template_bytes, invoke_bytes=view.invoke_bytes, expansion_estimate=envelope,
                  lua_end_bytes=end, lua_sampled_peak_bytes=sample, cpu_seconds=round(view.cpu, 4),
                  limit_test_bytes=limit)
    result['warning'] = max(result['source_bytes'] / ARTICLE, envelope / ARTICLE, sample / LUA, view.cpu / 7) >= WARN_AT
    return result


def site_styles(preview):
    naming = json.loads((ROOT / 'publishing/reader-editor-production.json').read_bytes())['resource_naming']
    sizes = {}
    for row in reader_styles(naming)[1:]:
        sheet = (preview / row['file']).read_bytes()
        if not sheet or sheet != (ROOT / row['source']).read_bytes():
            raise ValueError('Stale external stylesheet: ' + row['file'])
        sizes[row['file']] = len(sheet)
    return sizes


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('preview', type=Path)
    parser.add_argument('report', type=Path)
    parser.add_argument('--as-of', type=datetime.fromisoformat)
    args = parser.parse_args()
    today = args.as_of or datetime.now(timezone.utc)
    entries = {r['id']: r for r in registry(ROOT)}
    pages = [r for r in entries.values() if r['kind'] == 'pages' and r.get('generator') in (
        'tools.progress', 'tools.progress.map')]
    sheets = site_styles(args.preview)
    results = []
    for row in pages:
        html = (args.preview / (row['id'] + '.html')).read_bytes()
        for name in sheets:
            if html.count(f'<link rel="stylesheet" href="{name}">'.encode()) != 1:
                raise ValueError(f"Expected one stylesheet link for {name} in {row['id']}")
        stats = measure(row, entries, args.preview, today)
        # Repeat large pages with a tighter allocator limit. Sampling alone can miss temporary strings.
        if row['id'] == 'map' or max(stats['expanded_bytes'], stats['html_bytes']) >= 400000:
            for cap in (24, 28, 32, 36, 40, 45):
                try:
                    probe = measure(row, entries, args.preview, today, cap * MIB)
                except MemoryError:
                    continue
                if probe['expanded_bytes'] != stats['expanded_bytes']:
                    raise ValueError('Expansion changed under memory limit')
                stats['limit_test_bytes'] = cap * MIB
                stats['warning'] |= cap > 40
                break
            else:
                stats['warning'] = True
        results.append(stats)
        gc.collect()
    report = dict(engine='Lua 5.1 (Lupa)', as_of=today.isoformat(), page_limit=ARTICLE, lua_limit=LUA, warn_at=WARN_AT,
                  external_styles=sheets, pages=sorted(results, key=lambda r: -r['expansion_estimate']))
    args.report.write_bytes((json.dumps(report, ensure_ascii=False, indent=2) + '\n').encode())
    print('Pages measured', len(results), 'warnings', [r['id'] for r in results if r['warning']])


if __name__ == '__main__':
    main()
