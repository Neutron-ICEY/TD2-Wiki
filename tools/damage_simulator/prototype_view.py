"""Build the optional browser loadout view from the maintained equipment catalog."""
from .__main__ import OUTPUT, encode


VIEW = OUTPUT.with_name('prototypes.json')


def selected(row, fields):
    return {key:row[key] for key in fields.split() if key in row}


def project(db):
    view = selected(db,'schema build generation level powerBounds localization attributeLabels ordinaryTalentSprites excluded')
    view.update(view='loadout',client={'status':db['client']['status']})
    view['system'] = selected(db['system'],'quality qualityOrder minItemLevel upgradeCost levelCosts changeAugmentCosts '
                              'changeLayoutCost terminalChanceSettings xp currency sourceInfo panelOverrides conversionBlueprints')
    view['system']['currency'] = selected(db['system']['currency'],'uid binding name description sprite')
    view['system']['excludedTinkeringQualities'] = db['system']['tinkering']['excludedQualities']
    season = db['system']['seasonBonuses']
    view['system']['seasonBonuses'] = {k:[{'attribute':r['attribute']} for r in season[k]] for k in ('grants','tuning')}
    seasonal_stats = {r['attribute'] for k in ('grants','tuning') for r in season[k]}
    view['items'] = {uid:selected(r,'wikiId recordId modelUid name kind status baseQualities layoutType layoutSubType '
                                  'asset_ref sprite genType config socketOwner') for uid,r in db['items'].items()}
    groups, index, interned = {}, {}, {}
    for key,group in sorted(db['slotGroups'].items()):
        # Many distinct native configurations serialize identical slot arrays.
        # Include pending issues in the identity so a future review cannot merge unlike states.
        issues = db['unresolvedSlots'].get(key,[])
        identity = encode([group['slots'],issues])
        if identity not in interned:
            short = str(len(interned))
            interned[identity] = short
            groups[short] = {'slots':group['slots']}
        index[key] = interned[identity]
    view['slotGroups'] = groups
    view['unresolvedSlots'] = {index[k]:v for k,v in db['unresolvedSlots'].items()}
    def links(row):
        return {k:index.get(row[k]) for k in ('attributeSlots','talentSlots')}
    ranges = {k:str(i) for i,k in enumerate(sorted(db['primaryRanges']))}
    view['configs'] = {uid:dict(**links(r),primaryRange=ranges.get(r['primaryRange']),
                           baseSlots={q:links(g) for q,g in r['baseSlots'].items()}) for uid,r in db['configs'].items()}
    view['primaryRanges'] = {ranges[k]:{'fields':v['fields']} for k,v in db['primaryRanges'].items()}
    view['primaryCurves'] = {k:selected(v,'brackets genTypes qualityModifiers levelValues') for k,v in db['primaryCurves'].items()}
    socket_profiles, owners, seen = [], {}, {}
    for uid,row in sorted(db['sockets'].items()):
        identity = encode(row['slots'])
        if identity not in seen:
            seen[identity] = len(socket_profiles)
            socket_profiles.append({'slots':row['slots']})
        owners[uid] = seen[identity]
    view.update(socketOwners=owners,socketProfiles=socket_profiles)
    view['talentPools'] = {k:selected(v,'alias members removed') for k,v in db['talentPools'].items()}
    view['attributePools'] = {k:selected(v,'alias removed rolls') for k,v in db['attributePools'].items()}
    view['attributes'] = {k:selected(v,'key label inactiveName unit bonus decimals rounding sign categories wikiAttributeIds roles formula')
                          for k,v in db['attributes'].items() if v['roles'] or k in db['presetParameterSources'] or
                          k in seasonal_stats}
    view['augments'] = {k:selected(v,'name description sprite branches') for k,v in db['augments'].items()}
    view['layouts'] = {k:selected(v,'name description quality sprite type subType tags sourceInfo minExpertise unlockedByDefault '
                                  'add replace replaceValues replaceTalent') for k,v in db['layouts'].items()}
    view['replacementTalents'] = {k:selected(v,'name description sprite') for k,v in db['replacementTalents'].items()}
    used = {v['sprite'] for section in ('items','layouts','replacementTalents','augments') for v in view[section].values()}
    used.add(view['system']['currency']['sprite'])
    used.update(view['ordinaryTalentSprites'].values())
    view['sprites'] = {k:selected(v, 'asset_refs') for k,v in db['sprites'].items() if k in used}
    return view
