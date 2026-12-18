"""Read-only native review and the fixed, source-controlled skill catalog."""
import hashlib
import json
import re
from pathlib import Path
from tools.brand_sets.equipment import BASE_RULES
from tools.game_resources import digest as file_digest

from .attachments import DEFLECT_DURATION, attach, roll_attributes
from .acquisition import bind_acquisition, CENTRAL_PARK_PICKUP, QUARTERMASTER_UI
from .formulas import scenario
from .media import Media
from .native import Skills
from .tier_meter import DETAIL, SIDE, meter_settings

ROOT = Path(__file__).resolve().parents[2]
RECORDS = 'data/skills/records.json'
OWNER = 'tools/skills@v1'


def encode(data):
    return (json.dumps(data,ensure_ascii=False,indent=2,allow_nan=False)+'\n').encode()


def digest(data):
    return hashlib.sha256(data).hexdigest()


def provenance(root, paths):
    """Check just the consumed inputs against their own manifest rows and export receipts."""
    store = root/'resources/game'
    sources = json.loads((store/'source.json').read_bytes())['sources']
    wanted = {p.encode():p for p in paths}
    batches, checked = {}, {}
    path_field = re.compile(rb'"path":"([^"]+)"')
    with (store/'manifest.jsonl').open('rb') as stream:
        for line in stream:
            name = path_field.search(line)
            if not name or name[1] not in wanted:
                continue
            path = wanted[name[1]]
            entry = json.loads(line)
            if path in checked or entry['sha256'] != file_digest(store/'current'/path):
                raise ValueError('Skill input differs from the registered resource: '+path)
            source_id = entry['source_id']
            checked[path] = [source_id,entry['sha256']]
            batch = batches.setdefault(source_id,dict(build=sources[source_id].get('game_build'),files=0))
            batch['files'] += 1
    missing = paths-checked.keys()
    if missing:
        raise ValueError('Unregistered native skill input: '+', '.join(sorted(missing)))
    return dict(batches=batches, selected_manifest_sha256=digest(encode(dict(sorted(checked.items())))))


def expertise_input(text):
    paths = re.findall(r'^\s*path = "((?:Runtime|Update)/Max Upgrade Level)",?\s*$', text, re.M)
    if len(paths) != 1:
        raise ValueError('Skill expertise UI input requires review')
    return paths[0]


def collect(root, only=()):
    source = Skills(root)
    families = source.families(only)
    missing = set(only)-{f['name']['zh'] for f in families.values()}
    if missing:
        raise ValueError('Unknown skill family: '+', '.join(sorted(missing)))
    mods = attach(source,families)
    quartermaster = bind_acquisition(source,families)
    media = Media(root)
    media.bind(families)
    for family in families.values():
        for slot in family['sockets']:
            pool_attrs = set()
            for item in slot['mods']:
                if item.get('availability') in ('developer_item','developer_cache'):
                    continue
                pool_attrs.update(b['attribute'] for b in item.get('fixed_bonuses',[]))
                for quality in (item['qualities'] or {}).values():
                    for roll in quality:
                        pool_attrs.update(roll_attributes(roll,mods['pools']))
            slot['panel_links'] = {attr: [v['uid'] for v in family['variants'] if attr in source.panel_dependencies[v['uid']]]
                                   for attr in sorted(pool_attrs)}
            if DEFLECT_DURATION in pool_attrs:
                if slot['panel_links'][DEFLECT_DURATION]:
                    raise ValueError('Drone deflect duration gained a panel consumer')
                slot['inactive_attributes'] = [DEFLECT_DURATION]
    attributes = {u:source.dictionary.by_uid[u] for u in sorted(source.used)}
    if source.used & source.dictionary.ambiguous:
        raise ValueError('Ambiguous dictionary binding in the active skill graph')
    extra = ['hunter/nodes/compounds/'+n+'.mcompoundnode.decompiled' for n in
             ('itemdetail_skill_stats','itemdetail_skilltiers','itemdetail_shdresearchbonus')]
    extra += ['hunter/game system data/fruit/item/skilltier.fruit','hunter/skillscript/skillscript.fruit',
              'hunter/skillscript/skillmoddata.fruit','hunter/game system data/fruit/attribute/attribute_dictionary.fruit',
              'hunter/game system data/fruit/attribute/attribute_bonus.fruit','hunter/game system data/fruit/shdresearch/shdresearch.fruit',
              'hunter/game system data/fruit/base of operations/booskillmod.fruit','hunter/game system data/fruit/item/itemgeneration.fruit']
    meter = meter_settings(source.native)
    icon = meter['icon']
    _,texture,sprites = media.atlas(icon['sheet'])
    sprite_name,rect = sprites[icon['id']]
    if sprite_name != 'utility':
        raise ValueError('Native tier badge changed; review the shared yellow core binding')
    icon.update(sprite_name=sprite_name,bounds=list(rect),asset_ref='td2-state-yellow')
    attribute_detail = 'hunter/ui/compounds/itemdetail_attribute.mcompoundnode.decompiled'
    if DETAIL.removesuffix('.decompiled') not in source.native.file(attribute_detail).read_text('utf8'):
        raise ValueError('Attribute detail skill meter binding changed')
    extra += [SIDE,DETAIL,attribute_detail,icon['sheet']+'.decompiled',QUARTERMASTER_UI,CENTRAL_PARK_PICKUP,
              'hunter/skillscript/skill_player_pulse_howl.mskillscriptgraph.decompiled',
              'hunter/skillscript/statuseffect_howl.mskillscriptgraph.decompiled',
              'rogue/skillscript/skill_player_pulse_banshee.mskillscriptgraph.decompiled',
              'rogue/skillscript/skill_player_shield_deploy.mskillscriptgraph.decompiled',
              'hunter/ui/graphs/skills_pulse_banshee.muigraph.decompiled','hunter/ui/graphs/skills_shield_rifle.muigraph.decompiled',
              'hunter/game system data/fruit/skills/shield.fruit',
              'hunter/game system data/juice/ai/behavior/player_skill_firefly_base.mbehavior.decompiled',
              'hunter/game system data/fruit/pearl/pearlarea.fruit']
    extra.extend(v['deployment_controls']['graph'] for f in families.values() for v in f['variants']
                 if 'deployment_controls' in v)
    extra.extend(['hunter/game system data/juice/loot/loottables/ltdrp_sealed_cache_developer_balancing.mloottable',
                  'hunter/game system data/juice/loot/loottables/ltdrp_sealed_cache_skill_balancing.mloottable',
                  'hunter/nodes/compounds/modding_mod.mcompoundnode.decompiled',
                  'hunter/shaders/radial alpha mask.mshadergraph.decompiled'])
    contracts = {p:digest(source.native.file(p).read_bytes()) for p in extra}
    cap_source = 'hunter/nodes/compounds/itemdetail_shdresearchbonus.mcompoundnode.decompiled'
    cap_input = expertise_input(source.native.file(cap_source).read_text('utf8'))
    paths = {'raw_files/'+p for p in set(source.trees) | set(extra)}
    paths.add(texture)
    paths.update('raw_files/hunter/localization/packages/'+lang+'/menus.locpack' for lang in ('english','simplifiedchinese'))
    paths.update(['raw_files/hunter/game system data/rejuice/itemgenerationversions.rejuice'])
    for entry in media.entries.values():
        paths.add(entry['source'])
        if 'sheet' in entry:
            paths.add(entry['sheet'])
    records = dict(schema_version=1, families=families, attributes=attributes, attachments=mods, quartermaster=quartermaster,
                   media={k:{p:v for p,v in e.items() if p!='candidate'} for k,e in sorted(media.entries.items())},
                   unavailable=[dict(variant=v,mode=m,attribute=a,reason=r) for v,m,a,r in sorted(source.unknown)],
                   scenarios={m:scenario(m) for m in ('pve','pvp')}, tier_meter=meter,
                   expertise_cap=dict(source=cap_source,input=cap_input,rule=BASE_RULES+'#/expertise/max_level'),
                   contracts=contracts, inputs=sorted(paths), provenance=provenance(root,paths))
    return records, media


def changes(old, new, path=()):
    if old == new:
        return []
    if isinstance(old, dict) and isinstance(new,dict):
        return [p for k in sorted(old.keys()|new.keys()) for p in changes(old.get(k),new.get(k),(*path,k))]
    if isinstance(old,list) and isinstance(new,list):
        if 'values' in path and len(old)==len(new):
            return [p for i,(a,b) in enumerate(zip(old,new)) for p in changes(a,b,(*path,str(i)))]
        for key in ('uid','slot','level'):
            if all(isinstance(v,dict) and key in v for v in old+new):
                before, after = [{str(v[key]):v for v in seq} for seq in (old,new)]
                result = changes(before,after,path)
                if list(before)!=list(after):
                    result.append('/'.join((*path,'@order')))
                return result
    return ['/'.join(path)]


def review(root, output, only=()):
    records, _ = collect(root,only)
    current = root/RECORDS
    previous = current.read_bytes() if current.exists() else b'{}'
    result = dict(base_sha256=digest(previous), candidate_sha256=digest(encode(records)),
                  representative=bool(only), fields=changes(json.loads(previous),records),
                  unavailable=records['unavailable'])
    output.mkdir(parents=True,exist_ok=False)
    (output/'records.json').write_bytes(encode(records))
    (output/'review.json').write_bytes(encode(result))
    return result
