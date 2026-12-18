from pathlib import PurePosixPath

from tools.equipment import native_tree as tree, weapon_damage
from tools.equipment.native_attributes import AttributeRolls
from tools.equipment.weapons_native import EMBEDDED_NAMES, reviewed_weapon_names
from tools.skills.native import block, identity, image_path, tags
from .source import GEN, ITEM_SCHEMA, fields, target, unique_row


QUALITIES = ('Orange', 'GearSet')
SUBTYPES = {'mask':'Mask', 'chest':'BodyArmor', 'backpack':'Backpack', 'holster':'Holster',
            'gloves':'Gloves', 'kneepads':'Kneepad', 'SniperRifle':'MarksmanRifle',
            'SubMachinegun':'SubMachinegun'}


def config_index(game, version):
    entries, by_name = {}, {}
    for p in sorted(game.raw.glob(GEN+'configs/*'+version+'.mitemgenerationconfigs')):
        source = p.relative_to(game.raw).as_posix()
        for node in game.read(source)['children']:
            if not node['header'].startswith('ItemGenerationConfig '):
                continue
            name = node['header'].split(' : ')[0].split(' ', 1)[1]
            key = source, name
            unique_row(by_name, key, node)
            uid = target(tree.prop(node, 'myItemGenerationConfigLink'))
            if uid:
                entries.setdefault(uid, []).append(key)
    return entries, by_name


def config_parent(game,by_name,key):
    source,_ = key
    parent = by_name[key]['header'].partition(' : ')[2]
    if not parent:
        return None
    if (source,parent) in by_name:
        return source,parent
    includes = {p.lower() for p in game.native.includes(source)}
    parent_key, = [k for k in by_name if k[1]==parent and k[0] in includes]
    return parent_key


def config_member(game, by_name, key, member):
    ancestors = set()
    while key not in ancestors:
        ancestors.add(key)
        node = by_name[key]
        group = tree.child(node, member)
        if group is not None:
            return key, group
        parent = config_parent(game,by_name,key)
        if not parent:
            return key, None
        key = parent
    raise ValueError('Generation config inheritance cycle: ' + str(key))


def trace_preset_lineages(game,version,profiles,groups,unresolved):
    affected = set(unresolved) | {key for key,g in groups.items() if any(s.get('generationStatus') for s in g['slots'])}
    if not affected:
        return
    _,nodes = config_index(game,version)
    for profile in profiles.values():
        if not any(row['attributeSlots'] in affected for row in (profile,*profile['baseSlots'].values())):
            continue
        key = profile['source'],profile['definition']
        lineage,seen = [],set()
        while key:
            if key in seen:
                raise ValueError('Generation config inheritance cycle: '+str(key))
            seen.add(key)
            node = nodes[key]
            lineage.append(dict(source=key[0],definition=key[1],line=node['line'],
                                declares=[n['header'] for n in node['children']]))
            key = config_parent(game,nodes,key)
        profile['presetLineage'] = lineage


def config_target(game, owner):
    if owner is None:
        return None
    ref = tree.prop(owner,'myItemGenerationConfig')
    try:
        return target(ref)
    except ValueError:
        # Some legacy M1A definitions name the target without serializing its UID.
        # The reference instance has a different UID from the included config link.
        name = ref.partition(' = ')[2].strip('"')
        source = game.ids[identity(owner)][0][2]
        binding = game.native.definition(source,name=name,types={'ItemGenerationConfigLink'})
        if not binding:
            raise ValueError('Unresolved included generation config '+name+' in '+source)
        return binding['resource_uid'].upper()


def slots(game, by_name, key, member, quality_name):
    owner, group = config_member(game, by_name, key, member)
    if group is None:
        return None
    matches = [n for n in group['children'] if tree.prop(n,'myQuality') == quality_name]
    for line, _ in group['properties']:
        if ' = ' in line:
            name = line.split(' = ')[1]
            declaration, = [n for n in game.read(owner[0])['children'] if n['header'] == line.split()[0]+' '+name]
            if tree.prop(declaration, 'myQuality') == quality_name:
                matches.append(declaration)
    if not matches:
        return None
    quality, = matches
    result = []
    for n in block(quality,'mySlots')['children']:
        info = fields(n)
        row = {}
        for field, value in info.items():
            if field in ('myIsNamedAttribute','myIsNamedTalent','myIsCoreAttribute','myIsAugment','myIsRemoved'):
                row[field[2:3].lower()+field[3:]] = value == 'TRUE'
            elif field == 'myPresetAttribute':
                if value != '0'*32:
                    row['preset'] = value
            elif field == 'myPresetTalent':
                if uid := target(value):
                    row['preset'] = uid
            elif field == 'myPresetPercentage':
                row['presetPercentage'] = float(value)
            else:
                raise ValueError('Unreviewed generation slot field: ' + field)
        pool_field = 'myPossible'+('Talent' if member=='myTalentSlots' else 'Attribute')+'Lists'
        row['pools'] = [uid for line, _ in block(n,pool_field)['properties'] if (uid := target(line))]
        result.append(row)
    return dict(source=owner[0], definition=owner[1], quality=quality_name,line=quality['line'], slots=result)


def quality_groups(game, nodes, key, quality, groups):
    profile = {}
    for field, label in [('myAttributeSlots','attributeSlots'),('myTalentSlots','talentSlots')]:
        row = slots(game,nodes,key,field,quality)
        group_id = None
        if row:
            suffix = '' if quality=='Prototype' else '/'+quality
            group_id = row['source']+'#'+row['definition']+suffix+'/'+field
            groups[group_id] = row
        profile[label] = group_id
    return profile


def equipment(game, version, crafting, weapons):
    configs, nodes = config_index(game, version)
    items, profiles, groups, exclusions, sockets, primary = {}, {}, {}, {}, {}, {}
    unbound = dict(qualityListed={}, unresolved={}, qualityNotListed=0)
    for uid, bindings in game.ids.items():
        for kind, name, source in bindings:
            if kind not in ('ArmorItem','WeaponItem'):
                continue
            if uid not in crafting['items']:
                try:
                    row = game.native.record(source,uid)
                    owner = game.owner(row,'myValidQualities')
                except (OSError,ValueError) as error:
                    unbound['unresolved'][uid] = dict(type=kind,name=name,source=source,reason=str(error))
                    continue
                if owner and 'Prototype' in tags(owner,'myValidQualities'):
                    outside = dict(type=kind,name=name,source=source,qualityOwner=identity(owner))
                    try:
                        ancestors = list(game.native.lineage(row))
                        outside['catalogAncestors'] = [r['resource_uid'].upper() for r in ancestors
                                                       if (r.get('resource_uid') or '').upper() in crafting['items']]
                        quality = game.owner(row,'myQuality')
                        outside['declaredQuality'] = tree.prop(quality,'myQuality') if quality else game.default(ITEM_SCHEMA,'Item','myQuality')
                        owner = game.owner(row,'myItemGenerationConfig')
                        ref = config_target(game,owner)
                        outside['config'] = ref
                        outside['configBindings'] = [dict(source=p,definition=k) for p,k in configs.get(ref,())]
                        label = game.owner(row,'myUIName')
                        outside['label'] = game.localized(label,'myUIName',True) if label else None
                        for binding in outside['configBindings']:
                            for field in ('myAttributeSlots','myTalentSlots'):
                                origin, group = config_member(game,nodes,(binding['source'],binding['definition']),field)
                                binding[field] = dict(source=origin[0],definition=origin[1],line=group['line']) if group else None
                    except (OSError,ValueError) as error:
                        outside['unresolvedBinding'] = str(error)
                    unbound['qualityListed'][uid] = outside
                else:
                    unbound['qualityNotListed'] += 1
                continue
            base = crafting['items'][uid]
            row = game.native.record(source, uid)
            quality_owner = game.owner(row, 'myValidQualities')
            valid = tags(quality_owner, 'myValidQualities') if quality_owner else []
            if 'Prototype' not in valid:
                exclusions[uid] = 'quality-not-listed'
                continue
            allowed = [q for q in QUALITIES if q in valid]
            if not allowed or base['quality']=='Exotic' or weapons.get(uid,{}).get('kind') in ('exotic','signature'):
                exclusions[uid] = 'base-quality-outside-upgrade-rule'
                continue
            owner = game.owner(row, 'myItemGenerationConfig')
            link = config_target(game,owner)
            if len(configs.get(link, [])) != 1:
                exclusions[uid] = 'generation-config-unresolved'
                continue
            key, = configs[link]
            if link not in profiles:
                profile = dict(source=key[0], definition=key[1])
                owner, main = config_member(game,nodes,key,'myPrimaryAttributeRange')
                primary_key = owner[0]+'#'+owner[1] if main is not None else None
                if primary_key and primary_key not in primary:
                    primary[primary_key] = dict(source=owner[0],definition=owner[1],line=main['line'],fields=fields(main))
                profile['primaryRange'] = primary_key
                profile.update(quality_groups(game,nodes,key,'Prototype',groups))
                profile['baseSlots'] = {}
                profiles[link] = profile
            profile = profiles[link]
            for quality in allowed:
                if quality not in profile['baseSlots']:
                    profile['baseSlots'][quality] = quality_groups(game,nodes,key,quality,groups)
            augments = [s for s in groups.get(profile['talentSlots'],{}).get('slots',[])
                        if s.get('isAugment') and not s.get('isRemoved')]
            supported = profile['attributeSlots'] is not None and len(augments)==1
            subtype = base['slot']
            layout = 'Weapon' if kind=='WeaponItem' else ('GearSet' if 'GearSet' in allowed else 'BrandSet')
            name_node = game.owner(row,'myUIName')
            label = game.localized(name_node,'myUIName',optional=True) if name_node else None
            if kind=='WeaponItem' and label:
                corrected = reviewed_weapon_names(uid,label['guid'],label['en'],label['zh'])
                if corrected:
                    label.update(**corrected, nameSource='reviewed-menu-error')
            if kind=='WeaponItem' and label and not label['en'] and label['guid'] in EMBEDDED_NAMES:
                if english := game.bound_texts[label['guid']].get('embeddedEn'):
                    label.update(en=english,enSource='embedded-item-name')
            socket_owner = game.owner(row,'myItemSockets')
            socket_uid = identity(socket_owner) if socket_owner else None
            if socket_uid and socket_uid not in sockets:
                socket_source = game.ids[socket_uid][0][2]
                entries = []
                for z in block(socket_owner,'myItemSockets')['children']:
                    entries.append(dict(socket=tree.prop(z,'mySocketIO'),tags=tags(z,'myModTags'),
                                        minimum=tree.prop(z,'myRequiredItemQuality',game.default(ITEM_SCHEMA,'ItemSocket','myRequiredItemQuality')),
                                        maximum=tree.prop(z,'myMaxItemQuality',game.default(ITEM_SCHEMA,'ItemSocket','myMaxItemQuality')),
                                        excluded=tags(z,'myExcludedQualities'),blocked=tree.prop(z,'myIsAccessBlocked','FALSE')=='TRUE',
                                        preattached=target(tree.prop(z,'myPreattachedMods'))))
                sockets[socket_uid] = dict(source=socket_source,line=block(socket_owner,'myItemSockets')['line'],slots=entries)
            weapon = weapons.get(uid,{})
            art = weapon.get('asset_ref')
            image = None
            if kind=='ArmorItem':
                icon_owner = game.owner(row,'myIcon')
                image = image_path(icon_owner,'myIcon') if icon_owner else None
                if not image:
                    visual = game.owner(row,'myMaleVisualGearName')
                    if visual:
                        mesh = PurePosixPath(tree.prop(visual,'myMaleVisualGearName').strip('"')).stem
                        candidate = ('images/hunter/baked/ui/loose_images/generated icons/'+base['slot']+'/'
                                     +PurePosixPath(source).stem+'_'+mesh+'.png').lower()
                        if (game.root/'resources/game/current'/candidate).is_file():
                            image = candidate
                if image:
                    game.paths.add(image)
            sprite = None
            if not (image or art):
                icon_owner = game.owner(row,'myIconSprite')
                if icon_owner:
                    sprite = game.register_icon(icon_owner)
                    game._icon_owners.add(identity(icon_owner))
            gen_type = game.owner(row,'myAttributeGenType')
            items[uid] = dict(wikiId=base['entity_id'], source=source, name=label,
                              genType=tree.prop(gen_type,'myAttributeGenType') if gen_type else None,
                              modelUid=weapon.get('modelUid',uid), kind=weapon.get('kind',base['kind']),
                              recordId=base['record_id'],asset_ref=art,image=image,sprite=sprite,baseQualities=allowed,
                              validQualitiesOwner=identity(quality_owner), config=link, socketOwner=socket_uid,
                              layoutType=layout, layoutSubType=SUBTYPES.get(subtype,subtype),
                              status='configured' if supported else 'incomplete-generation')
    missing = crafting['items'].keys() - items.keys() - exclusions.keys()
    if missing:
        raise ValueError('Catalog item outside native discovery: '+str(sorted(missing)))
    return items, profiles, groups, exclusions, unbound, sockets, primary


def pool_rows(game, version, groups):
    attribute_pools, talent_pools, augment_uids = {}, {}, set()
    required = {p for g in groups.values() for s in g['slots'] for p in s['pools']}
    augment_pools = {p for g in groups.values() for s in g['slots'] if s.get('isAugment') for p in s['pools']}
    game.attributes.update(s['preset'] for key,g in groups.items() if key.endswith('/myAttributeSlots')
                           for s in g['slots'] if s.get('preset'))
    aliases = {}
    definitions = {}
    for p in sorted(game.raw.glob(GEN+'*lists/*'+version+'.mitemgeneration*lists')):
        src = p.relative_to(game.raw).as_posix()
        doc = game.read(src)
        for n in doc['children']:
            if n['header'].startswith(('AttributeListContainer ','TalentListContainer ')):
                unique_row(definitions, identity(n), (src,doc,n))
        for line, line_no in doc['properties']:
            if line.startswith(('AttributeListContainer ','TalentListContainer ')):
                uid = identity({'header':line})
                unique_row(aliases, uid, (target(line),src,line_no))
    power, = [n for n in tree.walk(game.read(weapon_damage.SETTINGS)) if n['header']=='myPowerDefinitions']
    bounds = weapon_damage.level_power_bounds(power,40)
    pending = list(sorted(required))
    while pending:
        pool = pending.pop()
        if pool in attribute_pools or pool in talent_pools:
            continue
        if pool in aliases:
            uid, src, line_no = aliases[pool]
            dest = talent_pools if src.endswith('talentlists') else attribute_pools
            dest[pool] = dict(alias=uid,source=src,line=line_no)
            if pool in augment_pools:
                augment_pools.add(uid)
            pending.append(uid)
            continue
        src, doc, n = definitions[pool]
        if n['header'].startswith('TalentListContainer'):
            members = [target(line) for line, _ in block(n,'myTalents')['properties']]
            removed = [target(line) for line, _ in block(n,'myRemovedTalentsUNSAFE')['properties']]
            talent_pools[pool] = dict(source=src,line=n['line'],members=members,removed=removed)
            if pool in augment_pools:
                augment_uids.update(members)
            continue
        rolls = {}
        for attr in block(n,'myAttributes')['children']:
            uid = tree.prop(attr,'myAttribute')
            game.attributes.add(uid)
            curve = AttributeRolls.block(doc,attr,'myQualityModifiers','QualityCurveModifierList')
            modifiers = [z for z in (curve or {}).get('children',[]) if tree.prop(z,'myQuality')=='Prototype']
            q = modifiers[0] if modifiers else {'properties':[]}
            if len(modifiers)>1:
                raise ValueError('Ambiguous Prototype curve in '+pool)
            edges = [AttributeRolls.endpoint(doc,attr,name,endpoint)
                     for name,endpoint in zip(('myRangeMin','myRangeMax'),bounds)]
            max_at_min = AttributeRolls.endpoint(doc,attr,'myRangeMax',bounds[0])
            modifier = float(tree.prop(q,'myModifier','1'))
            terminal = float(tree.prop(q,'myPrototypeMax','-1'))
            ordinary = {tree.prop(z,'myQuality'):float(tree.prop(z,'myModifier','1'))
                        for z in (curve or {}).get('children',[]) if tree.prop(z,'myQuality') in QUALITIES}
            unique_row(rolls,uid,dict(line=attr['line'],requiredLevel=int(tree.prop(attr,'myRequiredLevel','1')),
                                      powerEndpoints=edges,maxCurveAtMinPower=max_at_min,
                                      qualityModifier=modifier,prototypeMax=terminal,baseModifiers=ordinary))
        attribute_pools[pool] = dict(source=src,line=n['line'],rolls=rolls,
                                     removed=tags(n,'myRemovedAttributesUNSAFE'))
    return attribute_pools, talent_pools, augment_uids, bounds


def primary_curves(game, version):
    source = weapon_damage.CURVES.format(version)
    result = {}
    for row in game.read(source)['children']:
        qualities = {tree.prop(n,'myQuality'):float(tree.prop(n,'myModifier','1'))
                     for n in block(row,'myQualityModifiers')['children']}
        if 'Prototype' not in qualities:
            continue
        uid = tree.prop(row,'myAttribute')
        game.attributes.add(uid)
        result[uid] = dict(source=source,line=row['line'],qualityModifiers=qualities,
                           genTypes={tree.prop(n,'myGenType'):float(tree.prop(n,'myModifier','1'))
                                     for n in block(row,'myGenTypeModifiers')['children']},
                           brackets=[fields(n) for n in block(row,'myBracketedCurve')['children']])
    return result


def resolved_pool(pools,uid):
    seen = set()
    while 'alias' in pools[uid]:
        if uid in seen:
            raise ValueError('Cyclic generation pool alias: '+uid)
        seen.add(uid)
        uid = pools[uid]['alias']
    return pools[uid]


def ordinary_talent_sprites(game,groups,pools,replacements):
    uids = set()
    for key,group in groups.items():
        if not key.endswith('/myTalentSlots'):
            continue
        for slot in group['slots']:
            if slot.get('isAugment') or slot.get('isRemoved'):
                continue
            if slot.get('preset'):
                uids.add(slot['preset'])
                continue
            for pool in slot['pools']:
                row = resolved_pool(pools,pool)
                uids.update(set(row['members'])-set(row['removed']))
    result = {}
    for uid in sorted(uids-replacements.keys()):
        source,_ = game.locate(uid,{'Talent'})
        owner = game.owner(game.native.record(source,uid),'myIconSprite')
        result[uid] = game.register_icon(owner) if owner else None
        game._icon_owners.add(uid)
    return result
