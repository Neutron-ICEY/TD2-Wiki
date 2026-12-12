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
        path = 'pages/'+title.split(':')[-1]+ext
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
    for name in ('projection.json','combat.json','prototypes.json','assets-manifest.json','picker-search.json','talent-display.json','game-updates.json'):
        if 'data/' + name not in allowed:
            raise ValueError('Unverified build input: ' + name)
        body = js(manifest) if name == 'assets-manifest.json' else (preview / 'data' / name).read_bytes()
        packed = js(base64.b64encode(gzip.compress(body, mtime=0)).decode())
        title = 'Gadget:TD2DamageSimulatorData-' + digest(packed)[:20] + '.js'
        pages[title] = packed
        data[name] = dict(title=title, sha256=digest(body))
    css = (wiki_ui.UI_DIR/'sim.css').read_text('utf8')
    start = css.index('.simulator-preview {')
    css = css[:start] + css[css.index('.td2-simulator {',start):]
    css += '\n.td2-simulator .td2-weapon-art-image svg.inventory-item-image {display:block;width:100%;height:auto}\n'
    style = 'Gadget:TD2DamageSimulatorStyle-' + digest(css.encode())[:20] + '.css'
    pages[style] = css.encode()
    common = ROOT / 'ui/calculators'
    common_css = b'\n'.join((common / name).read_bytes() for name in ('loader.css','shell.css'))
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
        # The version button belongs to the Runtime, independently of the loadout data.
        info = wiki_ui.information_icon(entries)
        icon_name = info['title'].removeprefix('File:')
        files[icon_name] = info
        runtime = bundle('simulator/wiki-ui/app.mjs','DamageSimulatorRuntime','TD2DamageSimulatorRuntime',
                         dict(worker=worker, data=data, informationIcon=icon_name))
        calculators = {'damage':dict(runtime=runtime, style=style, module='TD2DamageSimulatorRuntime',
            dependencies=['ext.gadget.TD2P16SandboxStyle','ext.gadget.TD2P16SandboxScripts'])}
        shell = bundle('ui/calculators/huiji.js','CalculatorShell','TD2CalculatorShell',
                       dict(commonStyle=common_style, calculators=calculators))
    boot = (common/'entry.js').read_text('utf8').replace('__SHELL__', shell)
    pages['Gadget:TD2DamageSimulator.js'] = boot.encode()
    existing = json.loads((ROOT/'publishing/reader-editor-production.json').read_bytes())
    for dependency in existing['resource_naming']['reader']:
        pages[dependency['title']] = (ROOT / dependency['source']).read_bytes()
    reader = next(g for g in existing['resource_naming']['gadgets'] if g['name']=='TD2P16SandboxScripts')
    definition = reader['definition']
    definition['module'] = {**definition['module'],'scripts':['TD2DamageSimulator.js'],'dependencies':['mediawiki.util']}
    pages['Gadget definition:TD2DamageSimulator'] = js(definition)
    pages['MediaWiki:Gadget-TD2DamageSimulator'] = '配装伤害模拟器'.encode()
    # The player guide is an ordinary Reader page and goes out with the general publishing batch.
    for title in ('模板:TD2计算器','配装伤害模拟器'):
        pages[title] = (ROOT/registry[title]['source']).read_bytes()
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
    payloads['manifest.json'] = js(dict(mode='MANUAL',entry='Gadget:TD2DamageSimulator.js',runtime=runtime,
        shell=shell,common_style=common_style,calculators=calculators,bundle_inputs=bundle_inputs,
        worker=worker,style=style,data=data,targets=rows))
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
