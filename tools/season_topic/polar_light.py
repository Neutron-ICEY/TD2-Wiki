"""Polar Light bindings. Unknown server goals, rates and account state stay out of the facts."""
import re

from tools.equipment.native_tree import child, prop, tags, walk
from .native import JUICE, children, kind, link, name, one, sprite_ref, uid, valid_uid
from .snapshots import unique

PRIMER = 'hunter/ui/retained/graphs/mainmenu_primer.mretuigraph.decompiled'
COMMUNITY = 'community/communitychallenges.juice'
CURRENCIES = 'currencies/currencies.rejuice'
LOOT = 'loot/loottables'
ROSTER = ('hun_hunter_y8s4_a', 'hun_hunter_y8s4_b', 'rog_boss_alpha_y8s4_rogueagent',
          'rog_boss_bravo_y8s4_rogueagent', 'rog_boss_charlie_y8s4_rogueagent')


def graphs(text, title):
    """Restrict node and pin numbers to their own retained graph."""
    pattern = r'^([ \t]*)nodeName = "' + re.escape(title) + r'",\n[^\n]*\n[ \t]*},\n([ \t]*)graph = {\n(.*?)^\2},'
    return [m[3] for m in re.finditer(pattern, text, re.M | re.S)]


def graph_nodes(graph):
    nodes = {}
    for m in re.finditer(r'^([ \t]*)\[(\d+)] = {\n(.*?)^\1},', graph, re.M | re.S):
        unique(nodes, m[2], m[3])
    wires = re.findall(r'^\s*(\d+) 0 (\d+) (\d+),', graph, re.M)
    return nodes, wires


def constant(node, type_name):
    if 'type = "native:Constant"' not in node or 'valueType = "RShared:' + type_name + '"' not in node:
        raise ValueError('Unbound UI constant: ' + type_name)
    return valid_uid(one(re.findall(r'#&([A-F0-9]{32}),', node), type_name))


def ui_bindings(text):
    setup = one((g for g in graphs(text, 'Seasonal Event') if 'nodeName = "Personal Milestone Setup"' in g),
                'seasonal event data setup')
    nodes, wires = graph_nodes(one(graphs(setup, 'Personal Milestone Setup'), 'personal setup'))
    currencies = []
    for node_type in ('RClient_GetCommunityDonatedCurrencyNode', 'RClient_GetPersonalCommunityChallengeInfoNode'):
        endpoint = one((i for i, n in nodes.items() if f'type = "{node_type}"' in n), node_type)
        source = one((s for s, dest, _ in wires if dest == endpoint), 'currency input')
        currencies.append(constant(nodes[source], 'CurrencyDefinition'))
    currency = one(set(currencies), 'shared contribution currency')
    nodes, wires = graph_nodes(one(graphs(setup, 'Event Rewards'), 'event reward graph'))
    array = one((i for i, n in nodes.items() if 'type = "native:ArrayCreate"' in n), 'event reward array')
    one((dest for s, dest, _ in wires if s == array and 'accessTypeEnum = "Set"' in nodes[dest]),
        'bound reward array')
    pins = {}
    for source, dest, pin in wires:
        if dest == array:
            unique(pins, pin, constant(nodes[source], 'ItemType'))
    if not pins or len(set(pins.values())) != len(pins):
        raise ValueError('Missing or duplicate core reward')
    return currency, [pins[k] for k in sorted(pins, key=int)]


def item(export, path, node):
    return {'uid': uid(node), 'path': path, 'type': kind(node), 'name': export.localized(node, 'myUIName', english=True),
            'slot': prop(node, 'myEquipmentSlot'), 'quality': prop(node, 'myQuality'),
            'icon': prop(node, 'myIcon', '').strip('"') or None}


def single_loot(table):
    group = one(children(table, 'myLootGroups'), 'loot group')
    entry = one(children(group, 'myLootItemList'), 'loot item')
    if kind(entry) != 'LootItem':
        raise ValueError('Expected direct loot item')
    return entry


def item_index(export, item_uids, wanted_tags):
    """Filter the item library by actual tags, including reusable items from earlier seasons."""
    needles = tuple(x.encode('ascii').lower() for x in (*item_uids, *wanted_tags))
    found = {}
    matches = {tag: [] for tag in wanted_tags}
    directory = export.native.file(JUICE + 'item')
    for path in sorted(directory.glob('*.mitem')):
        if path.is_symlink() or not path.is_file():
            raise ValueError('Unsafe item input')
        raw = path.read_bytes().lower()
        if not any(n in raw for n in needles):
            continue
        source = 'item/' + path.name
        for node in export.doc(source)['children']:
            if 'uid=' not in node['header']:
                continue
            bound = set(tags(node, 'myTags')).intersection(wanted_tags)
            identity = uid(node)
            if identity in item_uids or bound:
                unique(found, identity, (source, node))
                for tag in bound:
                    matches[tag].append(identity)
    if set(item_uids) - found.keys():
        raise ValueError('Unresolved UI reward identity')
    return found, matches


def personal_rewards(export, community, currency):
    result, loot_tags = {}, {}
    for binding in children(community, 'myPersonalContributionRewards'):
        if link(binding, 'myTrackedCurrency')['uid'] != currency:
            continue
        threshold = int(prop(binding, 'myThreshold'))
        if threshold <= 0:
            raise ValueError('Bad contribution threshold')
        path, target = export.follow('item', link(binding, 'myRewardItem'), '.mitem')
        group_path, group = export.follow('rewards', link(binding, 'myReward'), '.mreward')
        grant = one(children(group, 'myRewards'), 'personal grant')
        if prop(grant, 'myIsRewardUsedAsTeaser') == 'TRUE' or (child(group, 'myRewardReferences') or {}).get('properties'):
            raise ValueError('Unconfirmed composite reward')
        row = dict(threshold=threshold, currency_uid=currency, item=item(export, path, target),
                   group_uid=uid(group), group_path=group_path, grant_uid=uid(grant), grant=kind(grant))
        if kind(grant) == 'RewardItem':
            if prop(grant, 'myItemTypeFile').strip('"').casefold() != (JUICE + path).casefold():
                raise ValueError('RewardItem and preview disagree')
            row['quantity'] = 1
        elif kind(grant) == 'RewardLoot':
            loot_path, table = export.follow(LOOT, link(grant, 'myLootTable'), '.mloottable')
            entry = single_loot(table)
            tag = one(tags(entry, 'myIncludeLootTags'), 'weapon tag')
            target_tags = set(tags(target, 'myTags'))
            if tag not in target_tags or target_tags.intersection(tags(entry, 'myExcludeLootTags')):
                raise ValueError('Loot and reward item disagree')
            group = one(children(table, 'myLootGroups'), 'weapon group')
            if prop(group, 'myDropChancePercentage') != '100.0' or child(group, 'myConditions'):
                raise ValueError('Unreviewed conditional milestone')
            row.update(loot_path=loot_path, loot_uid=uid(table), tag=tag, quantity=1)
            unique(loot_tags, tag, uid(target))
        else:
            raise ValueError('Unsupported reward kind')
        unique(result, str(threshold), row)
    if not result:
        raise ValueError('No personal rewards for tracked currency')
    return sorted(result.values(), key=lambda r: r['threshold']), loot_tags


def currency_record(export, identity):
    row = export.record(CURRENCIES, identity, 'CurrencyDefinition')
    return dict(uid=identity, path=CURRENCIES, currency_type=prop(row, 'myCurrencyType'),
                name=export.localized(row, 'myUIName', english=True))


def cache_bindings(export, currency):
    boxes = {}
    for key, suffix in [('gear', ''), ('bundle', '_5x'), ('apparel', '_apparel_version')]:
        path = 'item/sealed_cache_winter_event_y8s4' + suffix + '.mitem'
        box = one(export.doc(path)['children'], path)
        terms = child(box, 'myCurrencyRequirement')
        if link(terms, 'myCurrency')['uid'] != currency:
            raise ValueError('Wrong cache currency')
        loot = link(one(children(box, 'myLootTables'), 'cache loot table'), 'myLootTable')
        loot_path, table = export.follow(LOOT, loot, '.mloottable')
        boxes[key] = dict(uid=uid(box), path=path, price=int(prop(terms, 'myAmount')), currency_uid=currency,
                          name=export.localized(box, 'myUIName', english=True), description=export.localized(box, 'myDescription'),
                          loot_path=loot_path, loot_uid=uid(table))
        if key == 'apparel':
            boxes[key]['tag'] = one(tags(single_loot(table), 'myIncludeLootTags'), 'apparel tag')
    path = 'item/encrypted_cache_winter_event_y8s4_online_apparel.mitem'
    box = one(export.doc(path)['children'], path)
    if prop(box, 'myEncryptedCacheCategory') != 'Apparel':
        raise ValueError('Wrong premium cache category')
    key = currency_record(export, link(box, 'myKeyCurrency')['uid'])
    premium = link(box, 'myKeyCraftingCurrency')
    if premium['name'] != 'Premium_Currency':
        raise ValueError('Premium binding changed')
    key.update(cache_uid=uid(box), cache_path=path, funding_uid=premium['uid'],
               cache=export.localized(box, 'myUIName'), description=export.localized(box, 'myDescription'))
    return boxes, key


def vault_key(export):
    source = 'bounty/bnt_h_y8_s4_boss_03.mbounty'
    bounty = one(export.doc(source)['children'], source)
    path, reward = export.follow('rewards', link(bounty, 'myCompletionReward'), '.mreward')
    grant = one((r for r in children(reward, 'myRewards') if kind(r) == 'RewardCurrency'), 'vault grant')
    currency = one((n for n in walk(export.doc(CURRENCIES)) if kind(n) == 'CurrencyDefinition'
                    and name(n) == prop(grant, 'myCurrencyName')), 'vault currency')
    quantity = float(one((prop(n, 'myConstant3') for n in walk(grant) if prop(n, 'myConstant3')), 'flat reward'))
    if not quantity.is_integer() or quantity < 1:
        raise ValueError('Unreviewed vault reward')
    return dict(currency_record(export, uid(currency)), description=export.localized(currency, 'myDescription'),
                bounty=export.localized(bounty, 'myName'), bounty_uid=uid(bounty), bounty_path=source,
                reward_uid=uid(reward), reward_path=path, quantity=int(quantity))


def boss_bindings(export, currency, rewards):
    key_path = 'item/ri_vanityevent_y8s4_01_winter_event_gameplay_cache_key.mitem'
    key = one(export.doc(key_path)['children'], key_path)
    if link(key, 'myCurrencyResource')['uid'] != currency or prop(key, 'myIsAutoConvertedOnPickup') != 'TRUE':
        raise ValueError('Unverified key conversion')
    tag = one(tags(key, 'myTags'), 'key loot tag')
    result = dict(currency_record(export, currency), pickup=item(export, key_path, key),
                  conversion=int(prop(key, 'myResourceValue')), tag=tag, sources=[])
    follower = '3F2504D86AEB05D9000D9F75AE60D9A2'
    result['follower'] = dict(guid=follower, zh=export.text(follower), en=export.text(follower, 'en'))
    if result['conversion'] < 1 or result['follower']['en'] != 'Freeze Follower':
        raise ValueError('Unreviewed Polar Key source')
    bosses = {}
    for stem in ROSTER:
        path = 'ai/npc/' + stem + '.mnpc'
        npc = one(export.doc(path)['children'], path)
        loot_path, table = export.follow(LOOT, link(npc, 'myLootTable'), '.mloottable')
        actor = dict(uid=uid(npc), name=export.localized(npc, 'myUIName', english=True),
                     path=path, loot_path=loot_path, loot_uid=uid(table))
        unique(bosses, uid(npc), actor)
        bound = set()
        for entry in walk(table):
            if kind(entry) == 'LootItem':
                bound.update(tags(entry, 'myIncludeTags') + tags(entry, 'myIncludeLootTags'))
            if prop(entry, 'myTable') and 'winterevent_y8s4_01_project_key_single' in prop(entry, 'myTable').lower():
                key_loot, source = export.follow(LOOT, link(entry, 'myTable'), '.mloottable')
                matches = []
                formulas = [prop(n, 'myCustomFormula') for n in walk(source) if prop(n, 'myCustomFormula')]
                for node in walk(source):
                    if kind(node) == 'LootTagsAND':
                        matches.extend(s.split()[-1] for s, _ in node['properties'] if s.startswith('ItemTag '))
                if (matches != [tag] or formulas != ['Event.IsChristmas']
                        or result.get('loot_uid', uid(source)) != uid(source) or uid(npc) in result['sources']):
                    raise ValueError('Unverified event key source')
                result.update(loot_uid=uid(source), loot_path=key_loot, condition=formulas[0])
                result['sources'].append(uid(npc))
        for row, target in rewards:
            shared = {t for t in tags(target, 'myTags') if t.startswith('Winter_Event_y8s4_Drop_')} & bound
            if shared:
                row['tag'] = one(shared, 'boss loot tag')
                row['sources'].append(uid(npc))
    return bosses, result


def detail(export, rule, evidence):
    currency, core = ui_bindings(export.read(PRIMER))
    community = one(export.doc(COMMUNITY)['children'], COMMUNITY)
    challenges = {}
    for challenge in children(community, 'myChallenges'):
        if not name(challenge).startswith('PolarWinterCommunityChallenge'):
            continue
        if (prop(challenge, 'myIcon') and rule['media']['sprite']
                and sprite_ref(prop(challenge, 'myIcon')) != rule['media']['sprite']):
            raise ValueError('Conflicting challenge icon binding')
        row = dict(uid=uid(challenge), key=name(challenge), name=export.localized(challenge, 'myTitle', english=True),
                   description=export.localized(challenge, 'myDescription'))
        unique(challenges, row['key'], row)
    if not challenges or len({c['uid'] for c in challenges.values()}) != len(challenges):
        raise ValueError('Missing or duplicate Polar challenge identity')
    personal, weapon_tags = personal_rewards(export, community, currency)
    boxes, apparel = cache_bindings(export, currency)
    pool_tag = boxes['apparel']['tag']
    bonus = {r['item_uid'] for r in evidence.get('community_rewards', [])} - set(core)
    selected, matches = item_index(export, [*core, *sorted(bonus)], {pool_tag, *weapon_tags})
    for tag, expected in weapon_tags.items():
        if matches[tag] != [expected]:
            raise ValueError('Ambiguous personal weapon grant: ' + tag)
    collection = [item(export, *selected[k]) for k in sorted(matches[pool_tag])]
    if not collection or set(core).intersection(matches[pool_tag]):
        raise ValueError('Changed collection membership')
    rewards = [(dict(item(export, *selected[k]), sources=[]), selected[k][1]) for k in core]
    bosses, earned = boss_bindings(export, currency, rewards)
    keys = {'earned': earned, 'apparel': apparel, 'vault': vault_key(export)}
    if len({r['uid'] for r in keys.values()}) != len(keys):
        raise ValueError('Conflicting event currencies')
    return dict(uid=rule['uid'], ui=PRIMER, community=COMMUNITY, bosses=bosses, keys=keys, caches=boxes,
                observations=evidence, additional_items=[item(export, *selected[k]) for k in sorted(bonus)],
                core=[r for r, _ in rewards], milestones=personal, challenges=list(challenges.values()),
                collection=collection)
