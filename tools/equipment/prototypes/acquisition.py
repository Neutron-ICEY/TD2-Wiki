import re

from tools.equipment import native_tree as tree
from tools.equipment.crafting import currency_requirement
from tools.skills.native import block, identity, image_path, tags
from .source import GSD, JUICE, fields, target, unique_row


def members(node):
    """Keep sibling order, repeated entries, conditional branches and null pointers."""
    result = {}
    for line, _ in node['properties']:
        key,value = line.split(' ',1)
        if key.startswith('my'):
            result[key] = target(value) if value.startswith('<') and ' = ' in value else value
        else:
            value = target(line) if '< uid=' in line and ' = ' in line else value.rsplit(' ',1)[-1]
            result.setdefault('entries',[]).append([key,value])
    if node['children']:
        result['children'] = [dict(type=c['header'],**members(c)) for c in node['children']]
    return result


def directories(game, suffix):
    for namespace in ('hunter','rogue'):
        yield from sorted((game.raw/namespace/'game system data/juice').rglob('*'+suffix))


def acquisition(game, layouts, core, crafting):
    cache, resources, charts, tables = {}, {}, {}, {}
    layout_tags = {tag for r in layouts.values() for tag in r['tags']}
    table_seeds = set()
    for p in directories(game,'.mitem'):
        text = p.read_bytes()
        if b'\nBundleItem ' not in text and b'\nResourceItem ' not in text:
            continue
        if not re.search(rb'(?m)^\s*myQuality Prototype\s*$',text) and core.encode() not in text:
            continue
        src = p.relative_to(game.raw).as_posix()
        for node in game.read(src)['children']:
            if node['header'].startswith(('ResourceItem ','BundleItem ')) and identity(node) in game.blocked:
                continue
            if node['header'].startswith('ResourceItem '):
                if target(tree.prop(node,'myCurrencyResource'))==core:
                    uid = identity(node)
                    resources[uid] = dict(source=src,currency=core,name=game.localized(node,'myUIName',True),
                                          tags=tags(node,'myTags'),sprite=game.register_icon(node))
                    game._icon_owners.add(uid)
            if not node['header'].startswith('BundleItem '):
                continue
            table_block = tree.child(node,'myLootTables')
            currency_block = tree.child(node,'myCurrencies')
            links = [target(tree.prop(z,'myLootTable')) for z in (table_block or {}).get('children',[])]
            currency_rows = members(currency_block) if currency_block else None
            if tree.prop(node,'myQuality')!='Prototype' and core not in str(currency_rows):
                continue
            uid = identity(node)
            image = image_path(node,'myIcon')
            if image:
                game.paths.add(image)
            cache[uid] = dict(source=src,name=game.localized(node,'myUIName',True),tags=tags(node,'myTags'),
                              sprite=game.register_icon(node),image=image,lootTables=[u for u in links if u],
                              lootTableEntries=members(table_block) if table_block else None,currencies=currency_rows,
                              itemLimits={k:v for k,v in fields(node).items() if k in {
                                  'myPrescriptedLevel','myMaxNumberOfLootItems','myNumberOfGuaranteedItems','myLevelCapMin'}})
            game._icon_owners.add(uid)
            table_seeds.update(u for u in links if u)
    cache_tags = {t for r in cache.values() for t in r['tags'] if t.startswith(('Sealed_Cache_Prototype','Schematic_','Escalation_Vendor_','DarkZone_Vendor_Cache_Prototype'))}
    for p in directories(game,'.mlootqualitychart'):
        if not re.search(rb'(?m)^\s*myQuality Prototype\s*$',p.read_bytes()):
            continue
        src = p.relative_to(game.raw).as_posix()
        for n in game.read(src)['children']:
            if n['header'].startswith('LootQualityChart '):
                charts[identity(n)] = dict(source=src,definition=members(n))
    # Resolve target UIDs from actual fields. An include or the reference instance UID
    # alone does not make a reward reachable.
    tag_pattern = re.compile(rb'(?m)^\s*ItemTag [^\r\n]*? ([\w]+)\s*$')
    link_pattern = re.compile(rb'(?m)^\s*[^\r\n]*?<\s*uid=[\dA-Fa-f]{32}\s*>\s*=\s*[^\r\n]+? ([\dA-Fa-f]{32})\s*$')
    roots = set(cache) | set(layouts) | set(charts) | set(resources) | {core}
    matched_tags = layout_tags | cache_tags | {t for r in resources.values() for t in r['tags']}
    selected_tags = {v.encode() for v in matched_tags}
    sources = {}
    for p in directories(game,'.mloottable'):
        raw = p.read_bytes()
        declarations = re.findall(rb'(?m)^LootTable [^\r\n]*?<\s*uid=([\da-fA-F]{32})\s*>',raw)
        for raw_uid in declarations:
            uid = raw_uid.decode().upper()
            body = raw
            if len(declarations)>1:
                node = game.item(p.relative_to(game.raw).as_posix(),'LootTable',uid)
                body = object_fields(node)
            targets = {u.decode().upper() for u in link_pattern.findall(body)}
            related = selected_tags.intersection(tag_pattern.findall(body))
            unique_row(sources,uid,(p,targets))
            if related or targets.intersection(roots):
                table_seeds.add(uid)
    # The table itself may reference a shared sub-table without any prototype-specific tag.
    selected = set(table_seeds)
    while True:
        parents = {u for u,(_,ts) in sources.items() if u not in selected and ts & selected}
        if not parents:
            break
        # Only follow children of directly relevant tables. Generic children also used
        # elsewhere do not turn every unrelated parent into a prototype source.
        selected |= parents
    direct = set(selected)
    pending = list(selected)
    while pending:
        uid = pending.pop()
        for other in (sources[uid][1] - selected) & sources.keys():
            selected.add(other)
            pending.append(other)
    for uid in sorted(selected):
        src = sources[uid][0].relative_to(game.raw).as_posix()
        n = game.item(src,'LootTable',uid)
        tables[uid] = dict(source=src,role='related' if uid in direct else 'referenced',
                           groups=members(n))
        selectors = []
        for entry in tree.walk(n):
            if not entry['header'].startswith('LootItem '):
                continue
            for field in ('myIncludeTags','myIncludeLootTags','myExcludeTags','myExcludeLootTags'):
                values = sorted(set(tags(entry,field)) & matched_tags)
                if values:
                    selectors.append(dict(line=entry['line'],field=field,tags=values))
        if selectors:
            tables[uid]['itemSelectors'] = selectors
    related = roots | direct
    entry_points = {}
    for suffix in ('.mvendorconfig','.mreward'):
        for p in directories(game,suffix):
            raw = p.read_bytes()
            linked = {u.decode().upper() for u in link_pattern.findall(raw)} & related
            if not linked:
                continue
            src = p.relative_to(game.raw).as_posix()
            for n in game.read(src)['children']:
                if '< uid=' not in n['header']:
                    continue
                refs = {u.decode().upper() for u in link_pattern.findall(object_fields(n))} & linked
                if refs:
                    entry_points[identity(n)] = dict(source=src,type=n['header'].split()[0],refs=sorted(refs),
                                                     definition=members(n))
    diff_src = JUICE+'infinitedifficulty/infinitedifficulty.juice'
    diff, = game.read(diff_src)['children']
    diff_loot = target(tree.prop(diff,'myNPCLootTable'))
    if diff_loot not in tables:
        raise ValueError('Unresolved InfiniteDifficulty NPC loot root')
    source = JUICE+'crafting/deconstruction_definitions.juice'
    deconstruction = []
    for row in tree.walk(game.read(source)):
        qual = tree.child(row,'myQualityDefinitions')
        if not qual:
            continue
        for n in qual['children']:
            if tree.prop(n,'myQuality')!='Prototype':
                continue
            for c in block(n,'myCurrencies')['children']:
                if target(tree.prop(c,'myCurrencyDefinition'))==core:
                    tag = tree.prop(row,'myTag')
                    shared = crafting['deconstruction_rules'].get(tag,{}).get('qualities',{}).get('Prototype')
                    deconstruction.append(dict(tag=tag,line=c['line'],source=source,
                                               craftingRule=tag if shared else None,
                                               requirement=None if shared else dict(**currency_requirement(c),
                                               chance_percent=float(tree.prop(c,'myChance','100')),
                                               perk=tree.prop(c,'myActivatedWithPerk','FALSE')=='TRUE',
                                               extra_quantity=tree.prop(c,'myUseExtraQuantityBonus','FALSE')=='TRUE')))
    return dict(resources=resources,caches=cache,qualityCharts=charts,lootTables=tables,entryPoints=entry_points,
                schema=GSD+'fruit/loot/loottables.fruit',
                npcLoot=dict(source=diff_src,table=diff_loot,minTier=int(tree.prop(diff,'myMinTier')),
                             maxTier=int(tree.prop(diff,'myMaxTier')),currency=target(tree.prop(diff,'myRequiredCurrencyUID'))),
                deconstruction=deconstruction)


def object_fields(node):
    return '\n'.join(line for n in (node,*tree.walk(node)) for line,_ in n['properties']).encode()
