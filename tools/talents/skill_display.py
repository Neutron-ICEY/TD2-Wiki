"""Only the skill labels, bonuses and specialization rewards used by the Reader."""
from tools.publish import require
from .text import segments


def source_only(root):
    # The collaboration checkout tracks this placeholder instead of the Wiki artwork.
    return (root / 'assets/.gitkeep').is_file() and not (root / 'data/skills/records.json').exists()


def project(records, build):
    families = {}
    for key, family in records['families'].items():
        variants, mods = {}, {}
        for v in family['variants']:
            effect, = v['expertise']
            require(effect['type'] == 'UpgradeBonusType_Percentage' and effect['coefficients'] == [0, .01, 0],
                    'Skill no longer upgrades 1% per level: ' + v['uid'])
            label = records['attributes'][effect['attribute']]['label']['zh']
            row = dict(zh=v['name']['zh'], attribute=label, icon=v['symbol_ref'])
            if v.get('specialization'):
                row.update(en=v['name']['en'], spec=v['specialization']['uid'],
                           description=segments(v['description']['zh']))
            require(v['uid'] not in variants, 'Duplicate skill variant')
            variants[v['uid']] = row
        for socket in family['sockets']:
            for mod in socket['mods']:
                if mod.get('specialization'):
                    require(mod['uid'] not in mods, 'Duplicate specialization mod')
                    mods[mod['uid']] = dict(zh=mod['name']['zh'], en=mod['name']['en'],
                                            spec=mod['specialization']['uid'])
        families[key] = dict(zh=family['name']['zh'], variants=variants, mods=mods)
    return dict(build=build, families=families)
