"""Player-facing catalog admission, shared by equipment, skills and offline checks."""
import argparse
from datetime import date
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
FILE = 'data/equipment/admission.json'
UID = re.compile(r'[0-9A-F]{32}')
ENTITY_PREFIXES = {'常规武器', '奇特武器', '特有武器', '常规装备', '装备组', '奇特装备',
                   '技能', '天赋', '专长', '敌人', '材料'}
ENTITY_KINDS = {'weapon','set','exotic','skill_family','talent','specialization','enemy','material'}
MARKER = re.compile(r'\{\{\s*未汉化\s*\}\}')
HEADING = re.compile(r'^(={2,6})\s*([^=\n]+?)\s*\1\s*$',re.M)


def read(path):
    return json.loads(path.read_text('utf8'))


def native_uid(value):
    value = str(value).upper()
    if not UID.fullmatch(value):
        raise ValueError('Invalid native admission UID: ' + value)
    return value


def fragment(value):
    return '_'.join(value.replace('_', ' ').split())


class Admission:
    def __init__(self, legacy_uids, reviews, legacy_scopes=None):
        self.legacy = {native_uid(uid) for uid in legacy_uids}
        self.unavailable_blueprints = {}
        if len(self.legacy) != len(legacy_uids):
            raise ValueError('Duplicate legacy admission UID')
        # Old resources, schematics and NPCs are not general equipment approvals.
        self.legacy_scopes = {}
        for scope, values in (legacy_scopes or {}).items():
            members = {native_uid(uid) for uid in values}
            if len(members) != len(values):
                raise ValueError('Duplicate legacy admission UID in ' + scope)
            self.legacy_scopes[scope] = members
        self.reviews = {}
        for key, row in reviews.items():
            uid = native_uid(key)
            if uid in self.reviews:
                raise ValueError('Duplicate admission review: ' + uid)
            self.reviews[uid] = row
            state = row.get('status')
            if state not in ('live', 'pending', 'excluded') or not all(
                isinstance(row.get(field), str) and row[field].strip() for field in ('version', 'release_evidence')
            ):
                raise ValueError('Missing release review: ' + uid)
            if 'planned_opening' in row:
                try:
                    date.fromisoformat(row['planned_opening'])
                    confirmed = date.fromisoformat(row['release_confirmed_on']) if 'release_confirmed_on' in row else None
                except (TypeError, ValueError) as error:
                    raise ValueError('Invalid release date: ' + uid) from error
                # A calendar date never proves an unlock, even after it passes.
                if state == 'live' and (not confirmed or confirmed > date.today()):
                    raise ValueError('Missing observed release for scheduled item: ' + uid)
            if state != 'live':
                continue
            status = row.get('name_status')
            if status not in ('official', 'untranslated', 'native-english') or not all(
                isinstance(row.get(field), str) and row[field].strip() for field in ('english', 'name_evidence')
            ):
                raise ValueError('Incomplete localization review: ' + uid)
            native_uid(row.get('name_guid'))
            if status == 'official' and not row.get('chinese', '').strip():
                raise ValueError('Missing official Chinese display name: ' + uid)
            if status == 'untranslated' and row.get('chinese'):
                raise ValueError('Chinese name conflicts with untranslated status: ' + uid)
            anchors = row.get('legacy_anchors', [])
            if not isinstance(anchors, list) or any(not isinstance(a, str) or not a.strip() or
                    re.search(r'[#"<>|{}\[\]]', a) for a in anchors):
                raise ValueError('Invalid historical section fragment: ' + uid)
            normalized = {fragment(a) for a in anchors}
            if len(normalized) != len(anchors) or fragment(row.get('chinese') or row['english']) in normalized:
                raise ValueError('Duplicate historical section fragment: ' + uid)

    @classmethod
    def load(cls, root=ROOT):
        root = Path(root)
        data = read(root / FILE)
        if data.get('schema_version') != 1:
            raise ValueError('Unsupported player catalog admission schema')
        result = cls(data['legacy_uids'], data['reviews'], data.get('legacy_scopes'))
        acquisition = root / 'data/brand-sets/acquisition-methods.json'
        if acquisition.is_file():
            result.unavailable_blueprints = read(acquisition).get('unavailable_blueprints', {})
        for filename, key in [('native-map.json', 'unreleased_items'), ('weapon-skins.json', 'unreleased')]:
            path = root / 'data/equipment' / filename
            if not path.is_file():
                continue
            for uid, reason in read(path).get(key, {}).items():
                uid = native_uid(uid)
                if result.reviews.get(uid, {}).get('status') == 'live':
                    raise ValueError('Conflicting live and unreleased records: ' + uid)
                result.reviews[uid] = {'status': 'excluded', 'release_evidence': reason}
        return result

    def check(self, uid, display=None, english=None, *, scope=None):
        uid = native_uid(uid)
        row = self.reviews.get(uid, {})
        members = self.legacy if scope is None else self.legacy_scopes.get(scope, ())
        state = row.get('status', 'legacy' if uid in members else 'pending')
        if state not in ('legacy', 'live'):
            raise ValueError('Player catalog ' + state + ': ' + uid)
        if state == 'live':
            expected = row.get('chinese') or row['english']
            if ((display is not None and display != expected) or
                    (english is not None and english != row['english'])):
                raise ValueError('Reviewed player name differs: ' + uid)
        return row

    def check_material(self, uid, display=None):
        return self.check(uid, display, scope='materials')

    def name(self, uid, chinese, english):
        row = self.check(uid)
        display = english if not chinese and row.get('name_status') == 'untranslated' else chinese
        self.check(uid, display, english)
        if not display:
            raise ValueError('Player display name requires localization review: ' + uid)
        return display

    def marker(self, uid):
        return self.check(uid).get('name_status') == 'untranslated'

    def legacy_anchors(self, uid):
        return tuple(self.check(uid).get('legacy_anchors', ()))

    def blocked(self):
        return {uid for uid, row in self.reviews.items() if row['status'] in ('pending', 'excluded')}


def equipment_identities(records, crafting):
    for entity_id, entity in records['entities'].items():
        fields = entity['fields']
        if entity_id!='page:临时制作' or entity.get('kind')!='equipment_rule':
            identifier = native_uid(entity_id.partition(':')[2])
            yield identifier, fields.get('套装全称') or fields.get('装备组名称') or fields.get('装备名称'), fields.get('英文原名')
        if entity_id.startswith('weapon:'):
            for effect in entity.get('effects', []):
                # Preset weapon effects identify both the model and its talent, even without an icon.
                binding = re.fullmatch(r'weapon_([0-9a-fA-F]{32})_([0-9a-fA-F]{32})', effect['效果ID'])
                if binding:
                    yield binding[2], None, None
        for collection in entity.get('collections', {}).values():
            for item in collection['rows']:
                item = item.get('data', item)
                if item.get('装备UID'):
                    yield item['装备UID'], item.get('装备名称') or item.get('中文名称'), item.get('英文原名') or item.get('英文名称')
                for variant in item.get('variants', []):
                    yield variant['uid'], None, None
                for skin in item.get('skins', []):
                    yield skin['uid'], None, None
    for uid in crafting.get('items', {}):
        yield uid, None, None
    for row in crafting.get('materials', {}).values():
        yield row['currency_uid'], None, None


def check_equipment(admission, records, crafting):
    for uid, display, english in equipment_identities(records, crafting):
        admission.check(uid, display, english)
    for uid, blueprint in crafting.get('blueprints', {}).items():
        withheld = admission.unavailable_blueprints.get(uid)
        if withheld and blueprint['targets'] == [withheld['target']] and withheld.get('evidence','').strip():
            continue
        admission.check(uid, scope='blueprints')


def check_combat_npcs(policy, npcs):
    for uid in npcs:
        policy.check(uid, scope='combat_npcs')


def check_registry(root, entries=None):
    """Validate formal encyclopedia pages, including manually maintained subjects."""
    root=Path(root)
    policy=Admission.load(root)
    if entries is None:
        entries=read(root/'publishing/registry.json')['entries']
    equipment=read(root/'data/equipment/records.json')
    from tools.resource_topic import check_material_links
    check_material_links(root, entries, policy)
    skills_path=root/'data/skills/records.json'
    families=read(skills_path)['families'] if skills_path.is_file() else None
    manual_subjects={}
    for uid,review in policy.reviews.items():
        entity=review.get('page_entity')
        if entity:
            if entity in manual_subjects:
                raise ValueError('Duplicate reviewed page entity: '+entity)
            manual_subjects[entity]=uid
    for entry in entries:
        if entry['kind']!='pages' or entry['namespace']!=0:
            continue
        role,_,display=entry['title'].partition('/')
        entity=entry.get('related_entity') or ''
        known=equipment['entities'].get(entity)
        if role not in ENTITY_PREFIXES:
            if known or entity in manual_subjects or entity.partition(':')[0] in ENTITY_KINDS:
                raise ValueError('Player entity needs a canonical type prefix: '+entry['id'])
            continue
        if not display or not entity:
            raise ValueError('Player page requires a registered entity: '+entry['id'])
        if known:
            kind=known.get('kind')
            if known['template']=='武器信息':
                base,=(r['data'] for r in known['collections']['武器型号资料']['rows'] if r['data']['kind']!='named' or not r['data'].get('base_uid'))
                expected={'normal':'常规武器','named':'常规武器','exotic':'奇特武器','signature':'特有武器'}[base['kind']]
            else:
                expected={'brand_set':'常规装备','gear_set':'装备组','exotic_gear':'奇特装备','equipment_rule':'常规装备'}[kind]
            if role!=expected:
                raise ValueError('Player page role differs from its equipment record: '+entry['id'])
            if entity=='page:临时制作' and kind=='equipment_rule':
                continue
            uid=native_uid(entity.rpartition(':')[2])
        elif role=='技能' and entity.startswith('skill_family:'):
            uid=native_uid(entity.rpartition(':')[2])
            if families is not None and (entity not in families or families[entity]['uid'].upper()!=uid):
                raise ValueError('Skill page has no formal family: '+entry['id'])
        else:
            # A skin or other historic UID alone cannot enroll a new enemy, talent or specialization.
            uid=manual_subjects.get(entity)
            if not uid or policy.reviews[uid].get('page_type')!=role:
                raise ValueError('Player page requires a reviewed native binding: '+entry['id'])
        review=policy.check(uid)
        if review:
            primary=display.removesuffix('（'+review['english']+'）')
            policy.check(uid,primary)
        if review and not known and role!='技能':
            text=manual_text(root,entry)
            first=HEADING.search(text)
            check_marker(review,text[:first.start()] if first else text,entry['id'])
    by_id={entry['id']:entry for entry in entries}
    for uid,review in policy.reviews.items():
        host=review.get('host_page')
        if not host:
            continue
        target=by_id.get(host)
        if not target or target['kind']!='pages' or target['namespace']!=0:
            raise ValueError('Missing reviewed section host: '+uid)
        text=manual_text(root,target)
        headings=list(HEADING.finditer(text))
        label=review.get('section')
        matching=[(i,h) for i,h in enumerate(headings) if h[2].strip()==label]
        if review['status']!='live' and not matching:
            continue
        policy.check(uid,label)
        if len(matching)!=1:
            raise ValueError('Expected one reviewed section: '+host+'#'+str(label))
        index,heading=matching[0]
        end=headings[index+1].start() if index+1<len(headings) else len(text)
        section=text[heading.end():end]
        check_marker(review,section,host+'#'+label)
        for alias in policy.legacy_anchors(uid):
            anchors=re.findall(r'<span\s+id="([^"]+)"\s*>\s*</span>',section)
            if [fragment(anchor) for anchor in anchors].count(fragment(alias))!=1:
                raise ValueError('Missing old section fragment: '+host+'#'+alias)


def manual_text(root,entry):
    source=(root/entry['source']).read_text('utf8')
    return re.sub(r'<!--.*?-->|<nowiki\b[^>]*>.*?</nowiki\s*>','',source,flags=re.S|re.I)


def check_marker(review,text,subject):
    count=len(MARKER.findall(text))
    if count!=int(review.get('name_status')=='untranslated'):
        raise ValueError('Player page localization marker differs: '+subject)


def check_default_inputs(root, admission=None):
    """Read the same equipment lists and native loadouts as the shipped player picker."""
    root=Path(root)
    policy=admission or Admission.load(root)
    data=root/'data/damage-simulator'
    base=read(data/'projection.json')['data']
    combat=read(data/'combat.json')['data']
    prototype=read(data/'prototypes.json')
    check_combat_npcs(policy,combat['npcs'])
    for uid, *_ in read(root/'data/enemies/reader.json')['data']['index']['units']:
        policy.check(uid,scope='reader_npcs')
    for skin in read(root/'data/equipment/weapon-skins.json')['skins']:
        policy.check(skin['uid'])
    for uid in prototype['layouts']:
        policy.check(uid,scope='prototype_layouts')
    for weapon in base['weapons']:
        policy.check(weapon['uid'],weapon['name'])
    for uid in combat['weapons']:
        policy.check(uid)
    for uid in combat['grants']:
        policy.check(uid)
    for uid,item in combat['items'].items():
        policy.check(uid,item['name'])
    for entity,group in combat['sets'].items():
        policy.check(entity.partition(':')[2],group['name'])
    for item in base['skills']:
        policy.check(item['familyUid'])
        policy.check(item['uid'])
    for uid,item in prototype['items'].items():
        policy.check(uid)
        if item.get('modelUid'):
            policy.check(item['modelUid'])
    choices={**combat['attachments'],**combat['talents'],**prototype['augments']}
    choices.update({uid:None for uid,grants in combat['grants'].items() if 'specialization' in grants})
    for uid in choices:
        policy.check(uid)
    slot_count=0
    presets=sorted((root/'simulator/wiki-ui/presets').glob('*.json'))
    for path in presets:
        data=read(path)
        for slot,options in (('gear',combat['items']),('weapons',combat['weapons'])):
            for entry in data[slot].values():
                uid=entry['uid']
                if uid not in options:
                    raise ValueError('Preset option is absent: '+path.name+' / '+uid)
                policy.check(uid)
                slot_count+=1
                prototype_entry=entry.get('prototype',{})
                selected=[entry.get('talent'),prototype_entry.get('ordinaryTalent'),
                          (prototype_entry.get('augment') or {}).get('uid')]
                if slot=='weapons':
                    selected.extend(entry.get('mods',{}).values())
                for uid in filter(None,selected):
                    if uid not in choices:
                        raise ValueError('Preset choice is absent: '+path.name+' / '+uid)
                    policy.check(uid)
        spec=data.get('specialization') or {}
        for uid in filter(None,[spec.get('uid'),*spec.get('talents',[]),*data.get('watch',{}),
                                *(item['uid'] for item in data.get('talents',[]))]):
            if uid not in choices:
                raise ValueError('Preset talent or specialization is absent: '+path.name+' / '+uid)
            policy.check(uid)
    return {'weapons':len(base['weapons']),'armor':len(combat['items']),'sets':len(combat['sets']),
            'prototypes':len(prototype['items']),'skills':len(base['skills']),'attachments':len(combat['attachments']),
            'talents':len(combat['talents']),'augments':len(prototype['augments']),'presets':len(presets),'preset_slots':slot_count}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=ROOT)
    parser.add_argument('--staged', action='store_true', help='Read the proposed equipment and crafting inputs from stdin')
    parser.add_argument('--default-inputs', action='store_true', help='Also check the distributed calculator catalogs and presets')
    args = parser.parse_args()
    root = args.root
    admission = Admission.load(root)
    if args.staged:
        proposed = json.load(sys.stdin)
        check_equipment(admission, proposed['records'], proposed['crafting'] or {})
        return
    check_equipment(admission, read(root/'data/equipment/records.json'), read(root/'data/equipment/crafting.json'))
    print('Player equipment and crafting admission OK')
    if args.default_inputs:
        print(json.dumps(check_default_inputs(root,admission),ensure_ascii=False))


if __name__ == '__main__':
    main()
