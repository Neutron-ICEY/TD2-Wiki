"""Quartermaster identities, native UI fields, per-mode tiers and panel values."""
from collections import defaultdict
from functools import cached_property
from pathlib import Path, PurePosixPath
import re

from tools.equipment import native_tree as tree
from tools.equipment.native import Native, richtext, parameter
from .formulas import Dictionary, Unknown

BOO = 'hunter/game system data/juice/base of operations/'
SHD = 'hunter/game system data/juice/shdresearch/shdresearch.juice'
TAGS = 'hunter/game system data/rejuice/itemmodtaghierarchy.rejuice'
UID = re.compile(r'<\s*uid=([0-9A-F]{32})\s*>',re.I)
GUID = re.compile(r'guid = #([0-9A-F]{32})', re.I)
EMPTY = {'children': [], 'properties': []}


def block(node, field):
    return tree.child(node, field) or EMPTY


def scalar(node, field, default=''):
    return tree.prop(node, field, default).strip('"')


def identity(node):
    return UID.search(node['header'])[1].upper()


def refs(node):
    return [tree.reference(line[line.index('<'):]) for line, _ in node['properties']
            if not line.endswith('= NULLREFERENCE')]


def tags(node, field):
    return [line.rsplit(' ', 1)[-1] for line, _ in block(node, field)['properties']]


def image_path(node, field):
    path = scalar(node, field)
    return 'images/' + str(PurePosixPath(path.lower()).with_suffix('.png')) if path else None


def sprite(node):
    match = re.search(r'mySpriteId = (-?\d+), mySpritesheet = F\\"([^"\\]+)', scalar(node, 'myIconSprite'))
    return {'id': int(match[1]), 'sheet': match[2].lower()} if match else None


class Skills:
    def __init__(self, root):
        self.native = Native(root/'resources/game/current/raw_files')
        self.raw = self.native.root
        self.trees = {}
        self.used = set()
        self.unknown = set()
        self.panel_dependencies = defaultdict(set)

    def read(self, source):
        source = str(source).lower()
        if source not in self.trees:
            self.trees[source] = tree.parse(self.native.file(source).read_text('utf-8-sig'))
        return self.trees[source]

    def localized(self, node, field, optional=False):
        raw = scalar(node, field)
        if not raw or 'enabled = false' in raw:
            if optional:
                return None
            raise ValueError('Missing localized field ' + field + ' in ' + node['header'])
        match = GUID.search(raw)
        if not match:
            raise ValueError('Invalid localization: ' + raw)
        guid = match[1].upper()
        result = dict(guid=guid)
        for lang in ('en', 'zh'):
            value = self.native.localization(lang).get(guid)
            if value is None and not optional:
                raise ValueError('Missing ' + lang + ' localization ' + guid)
            result[lang] = value
        return result

    def item(self, path, kind=None, uid=None):
        nodes = [n for n in self.read(path)['children'] if UID.search(n['header'])
                 and (not kind or n['header'].startswith(kind+' '))
                 and (not uid or identity(n) == uid)]
        node, = nodes
        return node

    def linked(self, owner, reference, extension):
        ref = tree.reference(reference)
        includes = [line[8:].strip('"') for line, _ in self.read(owner)['properties'] if line.startswith('include ')]
        matches = [p for p in includes if PurePosixPath(p).name.lower() == ref['name'].lower()+extension]
        if not matches and extension == '.mtalent':
            # Some tier overrides reference the talent through the parent's includes.
            matches = [p.relative_to(self.raw).as_posix() for p in self.raw.glob(
                '*/game system data/juice/talent/' + ref['name'].lower() + extension)]
        path, = matches
        if path.startswith('./'):
            path = str(PurePosixPath(owner).parent/path)
        return path.lower(), self.item(path, uid=ref['uid'])

    @cached_property
    def dictionary(self):
        return Dictionary(self)

    @cached_property
    def tier_files(self):
        rows = {}
        for path in self.raw.glob('*/game system data/juice/item/*.mskilltier'):
            source = path.relative_to(self.raw).as_posix()
            node = self.item(source, 'SkillTier')
            link = scalar(node, 'mySkillMod')
            if link and not link.endswith('NULLREFERENCE'):
                uid = tree.reference(link)['uid']
                if uid in rows:
                    raise ValueError('Duplicate skill tier for ' + uid)
                rows[uid] = source
        return rows

    def tier_data(self, uid):
        source = self.tier_files[uid]
        lineage = []
        node = self.item(source, 'SkillTier')
        path = source
        while True:
            if path in [p for p, _ in lineage]:
                raise ValueError('Skill tier inheritance cycle')
            lineage.append((path, node))
            parent = node['header'].partition(' : ')[2]
            if not parent:
                break
            paths = [p[8:].strip('"') for p, _ in self.read(path)['properties'] if p.startswith('include ')]
            target, = [p.lower() for p in paths if PurePosixPath(p).stem.lower() == parent.lower()]
            path = str(PurePosixPath(path).parent/target) if target.startswith('./') else target
            node = self.item(path, 'SkillTier')
        def member(key):
            return next(((p, tree.child(n, key)) for p,n in lineage if tree.child(n, key) is not None), (None,None))
        def unlocks(owner, node):
            rows = []
            for row in node['children']:
                effects = block(row,'myEffects')
                grouped = defaultdict(list)
                for effect in effects['children']:
                    if not effect['header'].startswith('BonusAttributeRef '):
                        raise ValueError('Unsupported tier effect ' + effect['header'])
                    attr = scalar(effect, 'myAttributeUID')
                    bonus_type = self.dictionary.by_uid[attr]['bonus']
                    if bonus_type not in ('Percentage', 'FlatValue'):
                        raise ValueError('Unreviewed numeric tier bonus type: '+bonus_type)
                    grouped[attr, bonus_type].append(dict(name=effect['header'].partition(' ')[2].strip('"'),
                                                          value=float(scalar(effect,'myValue','0'))))
                    self.used.add(attr)
                # BonusAttributeRef takes its type from the target dictionary entry.
                # Combine only within this unlock and mode. Keep the authored operands.
                values = {}
                for (attr, _), entries in grouped.items():
                    values[attr] = entries[0] if len(entries)==1 else dict(
                        value=sum(entry['value'] for entry in entries), components=entries)
                talents = []
                for line, _ in effects['properties']:
                    if not line.startswith('Talent '):
                        raise ValueError('Unsupported tier reference ' + line)
                    ref = tree.reference(line[line.index('<'):])
                    talent_path, t = self.linked(owner, line[line.index('<'):], '.mtalent')
                    tooltip = self.localized(t, 'myToolTipText')
                    params = block(t, 'myBonusList')['children']
                    def replace(m):
                        p = params[int(m[1])]
                        spec = self.dictionary.by_uid[scalar(p, 'myAttributeUID')]
                        return parameter({'raw':scalar(p,'myValue','0'),'type':spec['bonus'],'round':spec['rounding']})
                    talents.append(dict(uid=ref['uid'], source=talent_path, name=self.localized(t,'myUIName'),
                                        description=richtext(re.sub(r'\{(\d+)\}',replace,tooltip['zh'])), text_guid=tooltip['guid']))
                tier = dict(level=int(scalar(row,'myRequiredAttributeValue')), effects=values, talents=talents)
                rows.append(tier)
            if [r['level'] for r in rows] != list(range(1,8)):
                raise ValueError('Unreviewed native tier thresholds at ' + owner)
            return rows
        owner, base = member('myUnlocks')
        regular = unlocks(owner, base)
        alternate = None
        pvp_path, overrides = member('myOverrides')
        for row in (overrides or EMPTY)['children']:
            if scalar(row,'myContextType','PvP') == 'PvP':
                if alternate is not None:
                    raise ValueError('Ambiguous PvP skill tiers')
                alternate = unlocks(pvp_path, block(row,'myUnlocks'))
        attr = next(scalar(n,'myRequiredAttributeUID') for _,n in lineage if scalar(n,'myRequiredAttributeUID'))
        self.used.add(attr)
        return dict(uid=identity(lineage[0][1]), sources=[p for p,_ in lineage], required_attribute=attr,
                    pve=regular, pvp_override=alternate)

    @cached_property
    def expertise(self):
        result = {}
        for n in tree.walk(self.read(SHD)):
            if not n['header'].startswith('SHDUpgradeBonusDefinition '):
                continue
            items = block(block(n, 'myItemsDefine'),'myItems')
            for ref in refs(items):
                entries = []
                for entry in block(n,'myUpgradeBonusLevelEntries')['children']:
                    for row in block(entry,'myUpgradeBonusList')['children']:
                        if not row['header'].startswith('SHDUpgradeBonusAttribute '):
                            continue
                        formula = block(row,'myValueFormula')
                        entries.append(dict(attribute=scalar(row,'myAttributeUID'), type=scalar(row,'myType'),
                            minimum=int(scalar(entry,'myMinLevelRange','0')), maximum=int(scalar(entry,'myMaxLevelRange','-1')),
                            coefficients=[float(scalar(formula,'my'+key,'0')) for key in 'ABC']))
                if entries:
                    result.setdefault(ref['uid'], []).extend(entries)
        return result

    def controls(self, node):
        result = []
        for category in (node or EMPTY)['children']:
            title = self.localized(category,'myTitle', True)
            for action in block(category, 'myControlList')['children']:
                result.append(dict(category=title, action=self.localized(action,'myAction'),
                    keyboard=self.localized(action,'myKeyboardMousePrompt',True), gamepad=self.localized(action,'myButtonPrompt',True),
                    input=scalar(action,'myInputType','All'), override=scalar(action,'myGameActionOverride')))
        return result

    def deployment_controls(self, family, platform):
        # Only inherit the input ports connected in the variant's reviewed deployment graph.
        reviewed = {
            'Pulse_Howl': ('Pulse_Achilles','SkillScriptFireEvent','QuickDeploy','skill_player_pulse_howl',
                           ['346395BC5F645D3B0005CA47503CE8FD']),
            'Guardian': ('RepairDrone','SkillScriptFireEvent','QuickDeploy','skill_player_drone_surveyor',
                         ['CE824DBD5C1034ED000971F1C63EB36D','CE824DBD5C13FEC90005A85E34F002F5']),
            'GasDrone': ('Bombardier','SkillScriptFireEvent','QuickDeploy','skill_player_drone_bombardier',
                         ['CE824DBD5C103B56000EE42B6FF03131']),
            'Blackout': ('Explosive','ThrowableFireEvent','Both','skill_player_seekermine_deploy',
                         ['CE824DBD5C104BE800049F664178A497','CE824DBD5C13EFC2000403E00D2A0150',
                          'CE824DBD5C13F001000403E812C30C47','CE824DBD5C13F03B000403F05ED6B482',
                          'CE824DBD5C13F89C0004D359778FEF5E']),
        }
        variants = {v['mod_tag']:v for v in family['variants']}
        for tag,variant in variants.items():
            if tag not in reviewed:
                continue
            donor,kind,deploy,behavior,actions = reviewed[tag]
            path,weapon = self.linked(family['platform_source'],scalar(platform,'myWeapon'),'.mweapon')
            events = {scalar(e,'myModTag'):e for e in block(weapon,'myFireEvents')['children']}
            for key in (tag,donor):
                event = events[key]
                if event['header'].split()[0]!=kind or scalar(event,'myDeployType')!=deploy:
                    raise ValueError('Skill deployment control changed: '+key)
            if kind=='ThrowableFireEvent':
                if any(scalar(events[key],'myThrowableItemConfigType')!='SeekerMine' for key in (tag,donor)):
                    raise ValueError('Seeker deployment item type changed: '+tag)
                for field in ('myImpactSkillScript','myTrajectorySkillScript'):
                    if tree.reference(scalar(events[tag],field))!=tree.reference(scalar(events[donor],field)):
                        raise ValueError('Seeker deployment script changed: '+field)
            script_path, script = self.linked(path,scalar(events[tag],'myImpactSkillScript'),'.mskillscriptjuice')
            graph = PurePosixPath(script_path).parent / scalar(script,'myGraphFilename')
            if graph.stem != behavior or (tag=='GasDrone' and tree.reference(scalar(events[tag],'myImpactSkillScript'))
                                         != tree.reference(scalar(events[donor],'myImpactSkillScript'))):
                raise ValueError('Skill input graph changed: '+tag)
            donor_rows = {r['action']['guid']:r for r in variants[donor]['controls']}
            if not all(action in donor_rows for action in actions):
                raise ValueError('Skill deployment prompt changed: '+tag)
            existing = {r['action']['zh'] for r in family['controls']+variant['controls']}
            missing = [a for a in actions if donor_rows[a]['action']['zh'] not in existing]
            if missing:
                variant['deployment_controls'] = dict(source=path, graph=graph.as_posix()+'.decompiled',
                                                      variant=variants[donor]['uid'], actions=missing)

    def panel(self, variant, ui, tiers):
        attributes = tags(ui, 'myAttributeList')
        if not attributes or len(attributes) != len(set(attributes)):
            raise ValueError('Empty or ambiguous panel in ' + variant)
        self.used.update(attributes)
        values = {}
        for mode in ('pve','pvp'):
            modes = tiers['pvp_override'] if mode == 'pvp' and tiers['pvp_override'] is not None else tiers['pve']
            table = []
            cores, = self.dictionary.names['skillpowerflatbonus']
            overcharge, = self.dictionary.names['skillpoweroverchargeflatbonus']
            cap = self.dictionary.evaluator(mode, {cores:6, overcharge:1}, self.used)(tiers['required_attribute'])
            if cap not in (6, 7):
                raise ValueError('Unreviewed skill tier cap ' + str(cap))
            for level in range(int(cap)+1):
                active = {uid:e['value'] for uid,e in modes[level-1]['effects'].items()} if level else {}
                evaluate = self.dictionary.evaluator(mode, active, self.panel_dependencies[variant], {tiers['required_attribute']:level})
                row = []
                for uid in attributes:
                    try:
                        row.append(round(evaluate(uid), 9))
                    except Unknown as error:
                        row.append(None)
                        self.unknown.add((variant, mode, uid, str(error)))
                table.append(row)
            values[mode] = table
        self.used.update(self.panel_dependencies[variant])
        return dict(attributes=attributes, values=values)

    def families(self, only=()):
        root = self.read(BOO+'boosettings.juice')
        sets, = [n for n in tree.walk(root) if n['header'] == 'mySkillSets']
        result = {}
        for ref in sorted(refs(sets), key=lambda r:r['name']):
            source = BOO+ref['name'].lower()+'.mbooskillset'
            node = self.item(source,'BOOSkillSet',ref['uid'])
            name = self.localized(node,'myName')
            if only and name['zh'] not in only:
                continue
            platform_source = scalar(node,'myPlatform').lower()
            platform = self.item(platform_source,'WeaponItem')
            script_path, script = self.linked(platform_source, scalar(platform,'myUseSkillScript'),'.mskillscriptjuice')
            family = dict(uid=ref['uid'], name=name, source=source, platform_source=platform_source, platform_uid=identity(platform),
                          platform_name=self.localized(platform,'myUIName'), script_source=script_path, script_uid=identity(script),
                          banner=image_path(node,'myBannerImage'), sprite=sprite(platform),
                          controls=self.controls(tree.child(script,'myControlCategoryList')), variants=[], sockets=[])
            family['ui_tier_attributes'] = tags(script, 'myUIAttributeSkillPowerList')
            for ui_attr in family['ui_tier_attributes']:
                self.used.add(ui_attr)
                formula = (self.dictionary.by_uid[ui_attr]['formula'] or '').lower()
                self.used.update(self.dictionary.names.get(formula, []))
            for socket in block(platform, 'myItemSockets')['children']:
                slot = scalar(socket,'mySocketIO')
                if slot.startswith('SocketSkill') or slot == 'SkillSkin':
                    family['sockets'].append(dict(slot=slot,tags=tags(socket,'myModTags')))
            for ref in refs(block(node, 'mySkillMods')):
                boo_source = BOO+ref['name'].lower()+'.mbooskillmod'
                boo = self.item(boo_source,'BOOSkillMod',ref['uid'])
                item_source = scalar(boo,'myItemType').lower()
                item = self.item(item_source)
                uid = identity(item)
                if 'Live_SkillVariant' not in tags(item, 'myTags') or sprite(boo) != sprite(item):
                    raise ValueError('Unreviewed skill identity or symbol ' + uid)
                modtags = tags(item,'myModTags')
                mod, = [m for m in block(script,'mySkillModDataList')['children'] if scalar(m,'myModTag') in modtags]
                ui = block(mod,'myUIInformation')
                tiers = self.tier_data(uid)
                costs = block(boo,'myCost')
                currency = scalar(costs,'myCurrency')
                variant = dict(uid=uid, source=item_source, boo_uid=ref['uid'], boo_source=boo_source,
                    name=self.localized(item,'myUIName'), description=self.localized(item,'myDescription'),
                    boo_name=self.localized(boo,'myName'), boo_description=self.localized(boo,'myDescription',True),
                    art=image_path(item,'myIcon'), sprite=sprite(item), mod_tag=scalar(mod,'myModTag'),
                    tiers=tiers, stats=self.panel(uid,ui,tiers), expertise=self.expertise.get(uid, []),
                    controls=[], status=[], cost=None,
                    cooldown=scalar(mod,'myCooldownAttributeUID'),
                    charges=dict(line.split(' ',1) for line,_ in block(mod,'myChargeConfig')['properties']))
                for e in variant['expertise']:
                    self.used.add(e['attribute'])
                if currency and not currency.endswith('NULLREFERENCE'):
                    variant['cost']=dict(currency=tree.reference(currency), amount=int(scalar(costs,'myCurrencyAmount','0')))
                for row in block(script,'myControlsPerModList')['children']:
                    if scalar(row,'myItemMod') in modtags:
                        variant['controls'].extend(self.controls(tree.child(row,'myControlList')))
                for line,_ in block(ui,'myStatusEffectFileList')['properties']:
                    path = re.search(r'"([^"]+\.mstatuseffect)"$',line)[1].lower()
                    status = self.item(path,'StatusEffect')
                    variant['status'].append(dict(source=path, uid=identity(status), name=self.localized(status,'myUIName')))
                family['variants'].append(variant)
            self.deployment_controls(family,platform)
            result['skill_family:'+family['uid'].lower()] = family
        return result
