"""Rebuild, check or review the Prototype relations of the equipment database."""
from hashlib import sha256
import json
from pathlib import Path

from tools import version_review
from tools.game_resources import consumed_build
from tools.equipment import native_tree as tree
from tools.skills.catalog import changes, provenance
from .acquisition import acquisition, members
from .effects import attributes, augments, preset_parameter_sources
from .generation import equipment, ordinary_talent_sprites, pool_rows, primary_curves, resolved_pool, trace_preset_lineages
from .localization import SUPPLEMENTS, attribute_labels, localized_texts
from .schematics import layouts, replacement_talents, system
from .source import GEN, GEN_SCHEMA, GSD, Source, read_json
from .values import EVIDENCE, apply_values, fixed_display


ROOT = Path(__file__).resolve().parents[3]
RECORDS = Path('data/equipment/prototypes.json')


def collect(root, identities=None):
    raw = root/'resources/game/current/raw_files'
    from tools.equipment.admission import Admission
    policy = Admission.load(root)
    blocked = policy.blocked()
    discovered = identities if identities is not None else version_review.identities(raw)
    game = Source(root, {uid: rows for uid,rows in discovered.items() if uid not in blocked})
    game.blocked = blocked
    version = tree.item_generation_version(game.native)
    game.paths.add('raw_files/'+tree.GENERATION_VERSIONS)
    inputs = ['data/equipment/crafting.json','data/equipment/native-map.json','data/equipment/attributes.json']
    crafting, mapping, shared = [read_json(root/p) for p in inputs]
    inputs.append('data/equipment/admission.json')
    weapons = {x['uid']:x for g in mapping['weapons'] for x in g['items']}
    for x in list(weapons.values()):
        for v in x.get('variants',[]):
            weapons.setdefault(v['uid'],dict(x,modelUid=x['uid']))
    items, configs, slot_groups, excluded, unbound, sockets, primary_ranges = equipment(game,version,crafting,weapons)
    inputs.append('data/equipment/gear-art.json')
    gear_art = read_json(root/inputs[-1])
    rendered = {uid for uid, item in items.items() if item['image']}
    if rendered != gear_art.keys():
        raise ValueError(f'Review gear inventory art for {sorted(rendered ^ gear_art.keys())}')
    for uid, art in gear_art.items():
        items[uid]['asset_ref'] = art['asset_ref']
    ap, tp, aug, power = pool_rows(game,version,slot_groups)
    primary = primary_curves(game,version)
    settings = system(game,crafting)
    schematics, layout_attrs = layouts(game,settings['sourceInfo'])
    for uid in schematics:
        policy.check(uid, scope='prototype_layouts')
    replacements = replacement_talents(game,schematics)
    ordinary_icons = ordinary_talent_sprites(game,slot_groups,tp,replacements)
    talents, graphs = augments(game,aug)
    loot = acquisition(game,schematics,settings['currency']['uid'],crafting)
    slot_parameters = preset_parameter_sources(game,slot_groups,read_json(root/EVIDENCE))
    stats = attributes(game,layout_attrs,settings['panelOverrides'],shared,ap,talents,primary)
    supplements = read_json(root/SUPPLEMENTS)
    labels = attribute_labels(game,stats,supplements['attributeLabels'])
    translations = localized_texts(game,supplements['strings'],
                                  (items,unbound,settings,schematics,replacements,talents,loot,stats,slot_parameters))
    inputs.append(SUPPLEMENTS)
    game.resolve_icons()
    inputs.append('data/asset-import/native-icons.json')
    game.paths.update('raw_files/'+p for p in game.native.cache)
    game.paths.update('raw_files/hunter/localization/packages/'+lang+'/menus.locpack' for lang in ('english','simplifiedchinese'))
    for schema in (GEN_SCHEMA,GSD+'fruit/talent/talent.fruit',GSD+'fruit/attribute/attribute_bonus.fruit',
                   GSD+'fruit/loot/lootquality.fruit',loot['schema']):
        game.text(schema)
    rules, = game.read(GEN+'settings/settings_'+version+'.juice')['children']
    quality_order = game.text(GSD+'fruit/loot/lootquality.fruit').split('enum ItemQuality')[1].split('}')[0]
    settings.update(rollSettings=members(rules),rollSettingsSource=GEN+'settings/settings_'+version+'.juice',
                    qualityOrder=quality_order.split('{')[1].split())
    proof = provenance(root,game.paths)
    build = consumed_build(proof['batches'])
    client = apply_values(root,build,version,ap,settings,talents,stats,primary,power[0])
    unresolved = resolve_presets(slot_groups,ap,client['status']=='verified-client',stats)
    trace_preset_lineages(game,version,configs,slot_groups,unresolved)
    return dict(schema=1,build=build,generation=version,level=40,powerBounds=list(power),client=client,
                provenance=dict(**proof,catalogInputs={p:sha256((root/p).read_bytes()).hexdigest() for p in inputs}),inputs=sorted(game.paths),
                system=settings,localization=translations,attributeLabels=labels,items=items,configs=configs,slotGroups=slot_groups,sockets=sockets,attributePools=ap,
                talentPools=tp,augments=talents,graphs=graphs,attributes=stats,layouts=schematics,
                replacementTalents=replacements,ordinaryTalentSprites=ordinary_icons,primaryCurves=primary,primaryRanges=primary_ranges,
                acquisition=loot,sprites=game.icons,excluded=excluded,
                discovery=unbound,presetParameterSources=slot_parameters,
                unresolvedSlots=unresolved)


def resolve_presets(groups, pools, reviewed, attributes):
    result = {}
    for key,group in groups.items():
        if not key.endswith('/myAttributeSlots'):
            continue
        for index, slot in enumerate(group['slots']):
            preset = slot.get('preset')
            percentage = slot.get('presetPercentage',-1)
            if slot.get('isRemoved') or (not preset and percentage<0):
                continue
            rows = {}
            for pool in slot['pools']:
                resolved = resolved_pool(pools,pool)
                for uid,row in resolved['rolls'].items():
                    if uid not in resolved['removed']:
                        rows.setdefault(uid,row)
            if preset and preset not in rows:
                if reviewed:
                    slot['generationStatus'] = 'skipped-unmatched-preset'
                else:
                    result.setdefault(key,[]).append(dict(slot=index,attribute=preset,reason='preset-outside-declared-pools'))
            elif reviewed and percentage>=0:
                if preset:
                    slot['fixedDisplay'] = fixed_display(rows[preset],group['quality'],percentage,attributes[preset])
                else:
                    slot['fixedDisplays'] = {uid:fixed_display(r,group['quality'],percentage,attributes[uid]) for uid,r in rows.items()}
    return result


def encode(data):
    # Maps can contain hundreds of independent UIDs. Keep each identity on its own line.
    def compact(value):
        return json.dumps(value,sort_keys=True,ensure_ascii=False,allow_nan=False,separators=(',',':'))
    sections = []
    for key, value in sorted(data.items()):
        if key in ('acquisition','discovery') and isinstance(value,dict):
            parts = []
            for k,v in sorted(value.items()):
                rows = ('{\n'+',\n'.join(compact(a)+':'+compact(b) for a,b in sorted(v.items()))+'\n}') if isinstance(v,dict) else compact(v)
                parts.append(compact(k)+':'+rows)
            body = '{\n'+',\n'.join(parts)+'\n}'
        elif isinstance(value,dict):
            body = '{\n'+',\n'.join(compact(k)+':'+compact(v) for k,v in sorted(value.items()))+'\n}'
        elif key=='inputs':
            body = '[\n'+',\n'.join(compact(path) for path in value)+'\n]'
        else:
            body = compact(value)
        sections.append(compact(key)+':'+body)
    return ('{\n'+',\n'.join(sections)+'\n}\n').encode()


def review(root, output, identities=None):
    data = collect(root,identities)
    blob = encode(data)
    current = (root/RECORDS).read_bytes() if (root/RECORDS).exists() else b'{}'
    result = dict(base_sha256=sha256(current).hexdigest(),candidate_sha256=sha256(blob).hexdigest(),
                  fields=changes(json.loads(current),data))
    output.mkdir(parents=True,exist_ok=False)
    (output/'prototypes.json').write_bytes(blob)
    (output/'review.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
    return result
