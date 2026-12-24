"""ISAC presentation values. Combat scripts are supporting evidence, not an effect simulator."""
from decimal import Decimal
import re
from .native import (JUICE, child, children, kind, link, name, one, parse, prop, reference, references,
                     sprite_ref, uid, valid_uid, walk)

ISAC = 'isacseasonalmodifiersdata/isacseasonalmodifiers.juice'
DICTIONARY = 'rogue/game system data/juice/attribute/dictionary/gameplay_isac_modifier_dictionary.mdict'
INVENTORY = 'hunter/ui/graphs/mainmenu_inventory_isac.muigraph.decompiled'


def number(value):
    return format(value.normalize(), 'f')


def parameter(node, entry, definitions, text, index):
    original = prop(node, 'myOriginalFormula').strip('"')
    bonus = prop(node, 'myBonusType')
    factor = {'Percentage': 100, 'FlatValue': 1}[bonus]
    result = dict(uid=uid(node), name=name(node), formula=original, bonus=bonus, unit=prop(node, 'myUnit'))
    # Some enemy parameters have no dictionary unit. The description supplies it.
    suffix = text.split('{' + str(index) + '}')[1].lstrip()
    result['suffix'] = next((x for x in ('%', '秒', '米') if suffix.startswith(x)), '')
    operands = {}

    def operand(key):
        if re.fullmatch(r'-?\d+(?:\.\d+)?', key):
            return Decimal(key)
        definition = definitions[key]
        raw = prop(definition, 'myOriginalFormula')
        operands[key] = dict(uid=uid(definition), value=raw)
        return Decimal(raw)

    terms = original.split(' / ')
    if len(terms) > 2:
        raise ValueError('Unknown display formula: ' + original)
    value = operand(terms[0]) * factor
    if len(terms) == 2:
        value /= operand(terms[1])
    values = [number(value)]
    special = children(node, 'mySpecializations')
    if special:
        xp = re.fullmatch(r'IsacModifierXP(\d+)', prop(entry, 'myXPType'))[1]
        result['levels'] = []
        for level, spec in enumerate(special, 2):
            condition = prop(spec, 'myCondition').strip('"')
            formula = prop(spec, 'myFormula').strip('"')
            if condition != f'Agent.IsacModifier{xp}Level = {level}':
                raise ValueError('Unknown ISAC condition: ' + condition)
            # Retain each referenced base even where it differs from level one.
            left, right = formula.split(' * ')
            values.append(number(operand(left) * operand(right) * factor))
            result['levels'].append(dict(condition=condition, formula=formula))
        if len(values) != int(prop(entry, 'myMaxLevel')):
            raise ValueError('Incomplete specializations')
    return dict(result, operands=operands, values=values)


def script_graph(export, script):
    node = one((n for n in parse(export.read(script['path']))['children'] if kind(n) == 'SkillScript'), 'script')
    if uid(node) != script['uid']:
        raise ValueError('Skill script UID mismatch')
    path = 'hunter/skillscript/' + prop(node, 'myGraphFilename').removeprefix('./').lower() + '.decompiled'
    return path, export.read(path)


def stage_ranges(export, wrapper, definitions):
    wrapper_path, wrapper_graph = script_graph(export, wrapper)
    paths = set(re.findall(r'filename = "(hunter/skillscript/[^"]+_coremodifier\.mskillscriptjuice)"', wrapper_graph))
    path = one(paths, 'core scripts')
    node = one((n for n in parse(export.read(path))['children'] if kind(n) == 'SkillScript'), 'core script')
    graph_path, graph = script_graph(export, dict(uid=uid(node), path=path))
    labels = re.findall(r'guid = #([A-F0-9]{32}),\s+lineVersion = [^{}]{0,200}?\btext = "([^"\n]+)",'
                        r'\s+type = "MenuLine"', export.read(INVENTORY))
    prefix = name(node).removeprefix('skillscript_').removesuffix('_coremodifier')
    year, _, season = prefix.split('_')
    rows = []
    for stage, label in re.findall(r'path = "Stage (\d+)/([^"]+) Start Value"', graph):
        label = label.removesuffix(' Bonus')
        guids = sorted({guid for guid, t in labels if t.casefold() == label.casefold()})
        zh = one({export.text(g) for g in guids}, label)
        item = dict(stage=int(stage), guids=guids, zh=zh)
        for end in ('start', 'end'):
            key = year + '_' + season + '_isac_core_' + label.lower().replace(' ', '_') + '_' + end + '_value_percentage'
            definition = definitions[key]
            if uid(definition) not in graph:
                raise ValueError('Missing ISAC graph attribute ' + key)
            raw = prop(definition, 'myOriginalFormula')
            item[end] = dict(uid=uid(definition), raw=raw, percent=number(Decimal(raw) * 100))
        rows.append(item)
    if not rows:
        raise ValueError('Missing global stage ranges')
    return dict(wrapper=wrapper_path, script=path, graph=graph_path, ui=INVENTORY, ranges=rows)


def talent(export, mod):
    rules = child(mod, 'myPlayerTalentRules') or child(mod, 'myNPCTalentRules')
    key = one(rules['properties'], 'ISAC talent')[0]
    path, rule = export.follow('talentrules', reference(key[key.index('<'):]), '.mtalentrules')
    result = dict(path=path, uid=uid(rule))
    scripts = {}
    for node in walk(rule):
        if kind(node) == 'RunSkillScript':
            ref = link(node, 'mySkillScript')
            source = 'hunter/skillscript/' + ref['name'].lower() + '.mskillscriptjuice'
            if 'uid=' + ref['uid'] not in export.read(source):
                raise ValueError('ISAC gameplay script reference mismatch')
            scripts[ref['uid']] = dict(uid=ref['uid'], path=source)
        if prop(node, 'myAttributeUID'):
            result['attribute'] = valid_uid(prop(node, 'myAttributeUID'))
            result['value'] = prop(node, 'myValue')
    result['scripts'] = list(scripts.values())
    if not scripts and 'attribute' not in result:
        raise ValueError('Unknown modifier rule: ' + path)
    return result


def modifiers(export, season, journey, rewards):
    config = one((node for node in walk(export.doc(ISAC))
                  if prop(node, 'myIsacModifiersSeason', '').strip('"') == JUICE + season['wrapper']), 'ISAC season')
    attributes = {uid(n): n for n in walk(parse(export.read(DICTIONARY))) if kind(n) == 'AttributeDefinition'}
    definitions = {name(n): n for n in attributes.values()}
    categories = {}
    for cat in children(config, 'myIsacMinorModifiersCategories'):
        for key in references(cat, 'myIsacMinorModifiers'):
            if key in categories:
                raise ValueError('Duplicate minor category membership')
            categories[key] = export.localized(cat, 'myUICategoryName')
    unlocks = {}
    for stage in journey['stages']:
        for grant in rewards.groups[stage['group']]['entries']:
            if 'modifier' in grant:
                if grant['modifier'] in unlocks:
                    raise ValueError('Duplicate journey unlock')
                unlocks[grant['modifier']] = stage['uid']
    rows = []
    for entry in children(config, 'myIsacModifiersEntries'):
        path, mod = export.follow('gameplaymodifier', link(entry, 'myIsacGameplayModifier'), '.mgameplaymodifier')
        group = prop(mod, 'myType')
        if group == 'IsacEnemyMaster':
            continue
        key = uid(mod)
        default = prop(entry, 'myIsUnlockedByDefault') == 'TRUE'
        if default == (key in unlocks) or (group == 'IsacMinor') != (key in categories):
            raise ValueError('ISAC source or category mismatch: ' + path)
        description = export.localized(mod, 'myDescription')
        refs = references(mod, 'myDescriptionAttributes')
        if {int(x) for x in re.findall(r'\{(\d+)\}', description['zh'])} != set(range(len(refs))):
            raise ValueError('Unbound ISAC parameter: ' + key)
        params = [parameter(attributes[k], entry, definitions, description['zh'], i) for i, k in enumerate(refs)]
        rows.append(dict(uid=key, name=export.localized(mod, 'myName'), description=description, type=group, path=path,
                         default=default, stage=unlocks.pop(key, None), category=categories.pop(key, None),
                         xp=prop(entry, 'myXPType'), maximum=int(prop(entry, 'myMaxLevel', '1')),
                         icon=sprite_ref(prop(mod, 'myIcon')), rule=talent(export, mod), parameters=params))
    if unlocks or categories or len({r['uid'] for r in rows}) != len(rows):
        raise ValueError('Unresolved or duplicate ISAC modifiers')
    core = one((row for row in rows if row['type'] == 'IsacCore'), 'core')
    ranges = stage_ranges(export, one(core['rule']['scripts'], 'global skill script'), definitions)
    return dict(path=ISAC, dictionary=DICTIONARY, entries=rows, core=ranges)
