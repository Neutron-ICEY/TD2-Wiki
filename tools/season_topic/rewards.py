"""Season rewards shared by passes, projects and scout objectives."""
from functools import cached_property
import re

from tools.equipment.native_tree import child, prop, reference, tags, walk
from .native import JUICE, children, kind, link, name, one, uid
from .polar_light import item_index

LEVEL = 40
CURVES = 'hunter/game system data/fruit/rewards/rewards.fruit'
CURRENCIES = 'currencies/currencies.rejuice'


def path_of(value, directory, extension):
    path = value.strip('"').lower().removeprefix(JUICE)
    if path.startswith('./'):
        path = directory + path[1:]
    if not re.fullmatch(directory + r'/[a-z0-9_]+\.' + extension, path):
        raise ValueError('Unexpected reward source: ' + value)
    return path


def amount(node, level=LEVEL):
    """CurveValue in rewards.fruit. More specific brackets override the default bracket."""
    eligible = [b for b in children(node, 'myCurveData') if int(prop(b, 'myMinLevel', 0)) <= level
                and (int(prop(b, 'myMaxLevel', -1)) == -1 or int(prop(b, 'myMaxLevel')) >= level)]
    lower = max(int(prop(b, 'myMinLevel', 0)) for b in eligible)
    bracket = one((b for b in eligible if int(prop(b, 'myMinLevel', 0)) == lower), 'reward bracket')
    curve = one(children(bracket, 'myCurves'), 'reward curve')
    if (prop(curve, 'myCurveModifier', 'PlayerLevel') != 'PlayerLevel'
            or child(bracket, 'myDifficultyModifiers') or int(prop(bracket, 'myWorldTier', -1)) != -1):
        raise ValueError('Unexpected conditional reward')
    a, b, c = [float(prop(curve, 'myConstant' + str(i), 0)) for i in (1, 2, 3)]
    n = a * level + b * level**2 + c
    if n <= 0 or not n.is_integer():
        raise ValueError('Non-integral or empty reward')
    return dict(amount=int(n), curve=[a, b, c], min_level=lower)


def eligible(group):
    for condition in walk(group):
        if kind(condition) != 'LootConditionLooterLevel':
            continue
        boundary = int(prop(condition, 'myLevel'))
        check = {'LessThanOrEqual': LEVEL <= boundary, 'GreaterThan': LEVEL > boundary,
                 'GreaterThanOrEqual': LEVEL >= boundary}
        if not check[prop(condition, 'myOperator')]:
            return False
    return True


def item(export, path, node):
    entry = dict(uid=uid(node), path=path, type=kind(node), slot=prop(node, 'myEquipmentSlot'),
                 icon=prop(node, 'myIcon', '').strip('"') or None)
    if kind(node) == 'CraftingBlueprintItem':
        entry['crafted_uid'] = link(node, 'myCraftedItem')['uid']
    if 'crafted_uid' not in entry or prop(node, 'myUIName'):
        entry['name'] = export.localized(node, 'myUIName')
    return entry


class Rewards:
    def __init__(self, export):
        self.export = export
        self.groups = {}
        self.tables = {}
        self.items = {}
        if 'Constant1 * Level + Constant2 * Level^2 + Constant3' not in export.read(CURVES):
            raise ValueError('Reward curve definition changed')

    @cached_property
    def currencies(self):
        return {name(node): node for node in self.export.doc(CURRENCIES)['children'] if kind(node) == 'CurrencyDefinition'}

    def project(self, node):
        path, grant = self.export.follow('rewards', link(node, 'myCompletionReward'), '.mreward')
        return self.group(path, grant)

    def group(self, path, grant):
        key = uid(grant)
        if key in self.groups:
            if self.groups[key]['path'] != path:
                raise ValueError('Conflicting reward paths')
            return key
        if kind(grant) == 'RewardGroup':
            entries = [self.entry(node) for node in children(grant, 'myRewards')]
            for field, _ in (child(grant, 'myRewardReferences') or {}).get('properties', []):
                ref = reference(field[field.index('<'):])
                source, part = self.export.follow('rewards', ref, '.mreward')
                if kind(part) != field.split()[0]:
                    raise ValueError('Reward reference type changed')
                entries.append(dict(self.entry(part), path=source))
        else:
            entries = [self.entry(grant)]
        if not entries:
            raise ValueError('Empty reward: ' + key)
        self.groups[key] = dict(path=path, entries=entries)
        return key

    def entry(self, node):
        export = self.export
        data = dict(type=kind(node), uid=uid(node))
        if prop(node, 'myIsRewardUsedAsTeaser') == 'TRUE':
            raise ValueError('Teaser in a grant')
        if kind(node) == 'RewardCurrency':
            key = prop(node, 'myCurrencyName')
            cur = self.currencies[key]
            data.update(currency=key, currency_uid=uid(cur), name=export.localized(cur, 'myUIName'), **amount(node))
        elif kind(node) == 'RewardXP':
            data.update(xp=prop(node, 'myXPType', 'XP'), **amount(node))
        elif kind(node) == 'RewardItem':
            path = path_of(prop(node, 'myItemTypeFile'), 'item', 'mitem')
            target = one(export.doc(path)['children'], path)
            self.items[uid(target)] = item(export, path, target)
            data.update(item=uid(target))
        elif kind(node) == 'RewardIsacGameplayModifierUnlock':
            data.update(modifier=link(node, 'myUnlockedIsacModifier')['uid'])
        elif kind(node) == 'RewardCollectible':
            data.update(collectible=link(node, 'myCollectible'))
        elif kind(node) == 'RewardLoot':
            path, table = export.follow('loot/loottables', link(node, 'myLootTable'), '.mloottable')
            data.update(table=uid(table), min_level=int(prop(node, 'myMinLevel', 0)))
            if uid(table) not in self.tables:
                groups = [g for g in children(table, 'myLootGroups') if eligible(g)]
                if groups and all(prop(g, 'myLootItemList') for g in groups):
                    # A list of possible equipment rolls does not identify specific items.
                    pools = [prop(g, 'myLootItemList').split()[1] for g in groups]
                    self.tables[uid(table)] = dict(path=path, pools=pools)
                else:
                    group = one(groups, path)
                    loot = one(children(group, 'myLootItemList'), path)
                    include = tags(loot, 'myIncludeTags')
                    direct = tags(loot, 'myIncludeLootTags')
                    alternatives = children(loot, 'myIncludeLootTags')
                    if direct:
                        if alternatives:
                            raise ValueError('Multiple loot alternatives')
                        include.append(one(direct, path))
                    if alternatives:
                        conjunction = one(alternatives, path)
                        if kind(conjunction) != 'LootTagsAND':
                            raise ValueError('Unreviewed loot operation')
                        include += [value.split()[-1] for value, _ in conjunction['properties']]
                    if not include or any(kind(n).startswith('myExclude') for n in walk(loot)):
                        raise ValueError('Unreviewed loot filter: ' + path)
                    self.tables[uid(table)] = dict(path=path, tags=include)
        else:
            raise ValueError('Unreviewed reward type: ' + kind(node))
        return data

    def resolve(self):
        # Only the final (narrow) tag needs an index. Check the full AND against each candidate.
        wanted = {row['tags'][-1] for row in self.tables.values() if 'tags' in row}
        found, matches = item_index(self.export, [], sorted(wanted))
        for data in self.tables.values():
            if 'tags' not in data:
                continue
            keys = data['tags']
            identity = one((k for k in matches[keys[-1]] if set(keys) <= set(tags(found[k][1], 'myTags'))), keys)
            self.items[identity] = item(self.export, *found[identity])
            data['item'] = identity
        return dict(level=LEVEL, formula=CURVES, groups=self.groups, loot=self.tables, items=self.items)


def season_pass(export, source, rewards):
    path = source['path']
    doc = export.doc(path)
    paths = [path] + [s.split('"')[1].removeprefix(JUICE) for s, _ in doc['properties']
                      if s.startswith('include "' + JUICE + 'rewards/') and s.endswith('.mtieredrewardset"')]
    # Some archived passes reference shared tier UIDs without including their table.
    if 'shared' in source and source['shared'] not in paths:
        paths.append(source['shared'])
    tiers = {}
    for table in paths:
        for n in export.doc(table)['children']:
            if kind(n) == 'TieredReward':
                if uid(n) in tiers:
                    raise ValueError('Duplicate tier definition')
                tiers[uid(n)] = table, n
    rows = {}
    for track, levels in source['tracks'].items():
        for level, key in levels.items():
            table, n = tiers[key]
            group_path = path_of(prop(n, 'myReward'), 'rewards', 'mreward')
            group = one(export.doc(group_path)['children'], group_path)
            if kind(group) != 'RewardGroup' or int(level) in rows:
                raise ValueError('Invalid season pass grant')
            rows[int(level)] = dict(level=int(level), track=track, uid=key, path=table,
                                    title=export.localized(n, 'myTitle'), quality=prop(n, 'myQuality'),
                                    texture=prop(n, 'myImage'), group=rewards.group(group_path, group))
    return [rows[i] for i in range(1, len(rows) + 1)]
