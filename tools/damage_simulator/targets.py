"""Selected NPC formula projections. NPCArmorFinal is never a routing decision."""
from tools.enemies.catalog import read
from tools.enemies.mechanics import evaluate, progression


def project_targets(native, dictionary, selection):
    output = []
    sources = set()
    for uid, source in selection['npcSources'].items():
        npc = native.record(source, uid)
        parent = native.linked(npc, 'myAttributeProgression')
        path, ref = parent['_source'], parent['resource_uid']
        node, = [n for n in read(path)['children'] if ref.lower() in n['header'].lower()]
        prog = progression({'fields': {'myAttributeProgression': {'uid': ref}}}, {ref:[(path,node)]})
        sources.update(prog['files'])
        role = native.scalar(npc, 'myMinRole', 'None')
        key = npc['internal_name'].lower()
        cases = []
        used = set()
        for level, difficulty, party in selection['npcConditions']:
            inputs = dict(selection['npcCommonInputs'])
            inputs.update({'agent.level':level,'agent.missiondifficulty':difficulty,'playercountfinal':party,
                           'npc_isfactioncleaner':int(key.startswith('cle_'))})
            for value in ('Elite','Veteran','Named'):
                inputs['agent.isrole'+value.lower()] = int(role == value)
            def value(name):
                result = evaluate(name, dictionary, inputs, prog['base_by_uid'], used)
                if 'value' not in result:
                    raise ValueError(f'Unresolved {key} {name}: {result}')
                return result['value']
            cases.append(dict(level=level,difficulty=difficulty,party=party,health=value('healthfinal'),
                              nativeArmor=value('npcarmorfinal')))
        refs = [dict(name=k, **{f:dictionary[k][0][f] for f in ('uid','source','line')}) for k in sorted(used)]
        sources.update(r['source'] for r in refs)
        owner, _, links = native.collection(npc,'myWeakPoints')
        parts = [dict(uid=l['target_uid'],name=l['context'][-1]['internal_name'],source=owner['_source'],
                      capacity=None,route=None) for l in links if l['field']=='myBodyPart']
        output.append(dict(uid=uid,name=key,source=source,role=role,progressionUid=ref,progressionSources=prog['files'],
                           formulaRefs=refs,cases=cases,ordinaryArmorRoute=None,parts=parts,partPools=None,
                           status='native-formula',simulation='identity-only'))
    return output, sources
