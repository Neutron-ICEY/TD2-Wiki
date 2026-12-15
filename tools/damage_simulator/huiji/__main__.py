"""Build the offline Huiji candidate from the same verified inputs as the Wiki preview."""
import argparse
import base64
import gzip
import hashlib
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from tools.damage_simulator import wiki_ui
from tools.publish import distribution
from tools.publish.batch import namespace_aliases, target_key
from tools.publish.bundle import load_state, title_key, wiki_text
from .art import prepare

ROOT = wiki_ui.ROOT
HERE = Path(__file__).parent


def digest(b):
    return hashlib.sha256(b).hexdigest()


def js(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode()


def page_payloads(pages, registrations, baseline):
    """Validate all final page bodies before staging any output files."""
    rows = []
    payloads = {}
    aliases = namespace_aliases(registrations)
    targets = set()
    for title,body in pages.items():
        wiki_text(body, title)
        ext = '.json' if title.startswith('Gadget definition:') else '' if title.startswith('Gadget:') else '.wiki'
        # A Wiki subpage is a single payload in the flat pages directory.
        path = 'pages/' + title.split(':')[-1].replace('/', '%2F') + ext
        key = target_key(title, aliases)
        if key in targets or path.casefold() in {p.casefold() for p in payloads}:
            raise ValueError('Duplicate simulator target or payload: ' + title)
        targets.add(key)
        payloads[path] = body
        old = baseline.get(key,{})
        rows.append(dict(title=title,path=path,sha256=digest(body),bytes=len(body),
                         baseline_revision=old.get('revision_id'),baseline_matches=old.get('content_hash') == digest(body)))
    return rows, payloads


def build(out, stage_art=False):
    out = out.resolve()
    if not out.is_relative_to((ROOT / 'dist').resolve()) or out == ROOT / 'dist' or out.exists():
        raise ValueError('Choose a fresh directory under dist')
    allowed = wiki_ui.build()
    registrations = json.loads(wiki_ui.REGISTRY.read_bytes())
    entries = registrations['entries']
    registry = {e['title']:e for e in entries}
    _, held, _ = distribution.load(ROOT)
    preview = wiki_ui.DEST
    data = {}
    pages = {}
    manifest = json.loads((preview / 'data/assets-manifest.json').read_bytes())
    art, additions = prepare(preview, manifest, entries)
    art_dir = ROOT / 'assets/site/damage-simulator'
    if stage_art:
        art_dir.mkdir(exist_ok=True)
        for name, body in additions.items():
            wiki_ui.write_bytes_if_changed(body, art_dir / name)
        return
    files = {}
    for name in sorted(set(art['files'].values()) | set(additions)):
        row = registry['File:' + name]
        body = additions.get(name)
        if body is None:
            body = (ROOT / row['source']).read_bytes()
        if digest(body) != row['content_sha256'] or digest(body) in held:
            raise ValueError('Image identity or distribution mismatch: ' + name)
        files[name] = row
    manifest['huijiArt'] = art
    def pack_data(name, owner):
        """Share content addresses for common inputs, keep each tool's own data private to its Runtime."""
        if 'data/' + name not in allowed:
            raise ValueError('Unverified build input: ' + name)
        body = js(manifest) if name == 'assets-manifest.json' else (preview / 'data' / name).read_bytes()
        packed = js(base64.b64encode(gzip.compress(body, mtime=0)).decode())
        title = f'Gadget:TD2{owner}Data-' + digest(packed)[:20] + '.js'
        pages[title] = packed
        return dict(title=title, sha256=digest(body))

    for name in ('projection.json','combat.json','prototypes.json','assets-manifest.json','picker-search.json','talent-display.json','game-updates.json'):
        data[name] = pack_data(name, 'DamageSimulator')
    threat_data = {**data, 'threat.json': pack_data('threat.json', 'ThreatCalculator')}

    def stylesheet(filename, owner):
        css = (wiki_ui.UI_DIR / filename).read_text('utf8').encode()
        title = f'Gadget:TD2{owner}Style-' + digest(css)[:20] + '.css'
        pages[title] = css
        return title

    style = stylesheet('sim.css', 'DamageSimulator')
    threat_style = stylesheet('threat.css', 'ThreatCalculator')
    common = ROOT / 'ui/calculators'
    common_css = b'\n'.join((common / name).read_bytes() for name in ('loader.css','shell.css'))
    common_css += b'\n' + (wiki_ui.UI_DIR / 'workbench.css').read_bytes()
    common_css += b'\n.td2-simulator .td2-weapon-art-image svg.inventory-item-image {display:block;width:100%;height:auto}\n'
    common_style = 'Gadget:TD2CalculatorStyle-' + digest(common_css)[:20] + '.css'
    pages[common_style] = common_css
    with TemporaryDirectory(dir=ROOT / 'dist') as temporary:
        tmp = Path(temporary)
        bundle_inputs = {}
        def bundle(entry, name, module='', config=None):
            dest = tmp / (name + '.js')
            cmd = ['node',str(HERE/'bundle.mjs'),str(ROOT/entry),str(dest),module]
            if config:
                args = tmp/'release.json'
                args.write_bytes(js(config))
                cmd.append(str(args))
            subprocess.run(cmd,cwd=ROOT,check=True)
            body = dest.read_bytes()
            title = f'Gadget:TD2{name}-' + digest(body)[:20] + '.js'
            pages[title] = body
            bundle_inputs[title] = json.loads((tmp / (name + '.js.inputs.json')).read_bytes())
            return title
        worker = bundle('simulator/worker.mjs','DamageSimulatorWorker')
        threat_worker = bundle('simulator/threat/worker.mjs', 'ThreatCalculatorWorker')
        # The version button belongs to the Runtime, independently of the loadout data.
        info = wiki_ui.information_icon(entries)
        icon_name = info['title'].removeprefix('File:')
        files[icon_name] = info
        runtime = bundle('simulator/wiki-ui/app.mjs','DamageSimulatorRuntime','TD2DamageSimulatorRuntime',
                         dict(worker=worker, data=data, informationIcon=icon_name))
        threat_runtime = bundle('simulator/wiki-ui/threat-app.mjs', 'ThreatCalculatorRuntime', 'TD2ThreatCalculatorRuntime',
                                dict(worker=threat_worker, data=threat_data, informationIcon=icon_name))
        dependencies = ['ext.gadget.TD2P16SandboxStyle', 'ext.gadget.TD2P16SandboxScripts']
        calculators = {
            'damage': dict(runtime=runtime, style=style, module='TD2DamageSimulatorRuntime', dependencies=dependencies),
            'threat': dict(runtime=threat_runtime, style=threat_style, module='TD2ThreatCalculatorRuntime', dependencies=dependencies),
        }
        shell = bundle('ui/calculators/huiji.js','CalculatorShell','TD2CalculatorShell',
                       dict(commonStyle=common_style, calculators=calculators))
    boot = (common/'entry.js').read_text('utf8').replace('__SHELL__', shell)
    pages['Gadget:TD2DamageSimulator.js'] = boot.encode()
    existing = json.loads((ROOT/'publishing/reader-editor-production.json').read_bytes())
    for dependency in existing['resource_naming']['reader']:
        pages[dependency['title']] = (ROOT / dependency['source']).read_bytes()
    if 'enemy_atlas' in existing['resource_naming']:
        from tools.enemy_reader import production as atlas
        _, release = atlas.assemble(ROOT, entries, existing['resource_naming']['enemy_atlas'])
        pages['Gadget:TD2Reader.js'] = atlas.bind(pages['Gadget:TD2Reader.js'], release)
    reader = next(g for g in existing['resource_naming']['gadgets'] if g['name']=='TD2P16SandboxScripts')
    definition = reader['definition']
    definition['module'] = {**definition['module'],'scripts':['TD2DamageSimulator.js'],'dependencies':['mediawiki.util']}
    pages['Gadget definition:TD2DamageSimulator'] = js(definition)
    pages['MediaWiki:Gadget-TD2DamageSimulator'] = '配装伤害模拟器与配装仇恨模拟器'.encode()
    # Both guides are ordinary Reader pages in the general publishing batch.
    articles = {}
    for key in ('template-td2-calculator', 'site-damage-simulator', 'site-threat-calculator'):
        entry = next(row for row in entries if row['id'] == key)
        articles[key] = entry['title']
        pages[entry['title']] = (ROOT / entry['source']).read_bytes()
    for row in entries:
        if row['source'].startswith('assets/site/calculators/') or row['id'] == 'damage-simulator-background':
            files[row['title'][5:]] = row
    baseline = load_state(ROOT/'publishing/baseline.json', registrations['target'], root=ROOT)
    rows, payloads = page_payloads(pages, registrations, baseline)
    for name,row in sorted(files.items()):
        title = row['title']
        old = baseline.get(title_key(title,6),{})
        body = (ROOT/row['source']).read_bytes()
        if len(body)>10485760 or digest(body) != row['content_sha256'] or digest(body) in held:
            raise ValueError('Invalid File payload: '+name)
        current = old.get('content_hash') == digest(body)
        path = None if current else 'files/'+name
        if path:
            payloads[path] = body
        rows.append(dict(title=title,id=row['id'],source=row['source'],path=path,sha256=digest(body),
                         bytes=len(body),baseline_revision=old.get('revision_id'),baseline_matches=current))
    payloads['manifest.json'] = js(dict(mode='MANUAL',entry='Gadget:TD2DamageSimulator.js',runtime=runtime,articles=articles,
        shell=shell,common_style=common_style,calculators=calculators,bundle_inputs=bundle_inputs,
        worker=worker,style=style,data=data,targets=rows,
        threat=dict(worker=threat_worker, data=threat_data)))
    with TemporaryDirectory(dir=out.parent) as staging:
        staged = Path(staging) / 'candidate'
        (staged / 'pages').mkdir(parents=True)
        (staged / 'files').mkdir()
        for relative, body in payloads.items():
            (staged / relative).write_bytes(body)
        staged.rename(out)
    print(f'{len(pages)} pages, {len(files)} File dependencies, {sum(bool(r["path"]) for r in rows)-len(pages)} File candidates -> {out}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output',required=True,type=Path)
    parser.add_argument('--stage-art',action='store_true',help='Generate native PNG atlas sources for registration')
    args = parser.parse_args()
    build(args.output,args.stage_art)
