"""Compact Reader projection of the reviewed catalog. The browser selects precomputed rows."""
from decimal import Decimal, ROUND_CEILING, ROUND_FLOOR, ROUND_HALF_UP
import json
import re
import subprocess
from tools.brand_sets.equipment import load_base_rules
from tools.brand_sets.navbox import markup
from tools.brand_sets.dependencies import active_wikitext
from tools.equipment.native import richtext
from tools.equipment.wikitext import named_argument, segments
from tools.generation import plan, apply
from tools.identity import raw_json
from .attachments import constant_roll, roll_attributes
from .catalog import OWNER, RECORDS

UNITS = {'Value':'', 'HP':'HP', 'Seconds':'秒', 'Meters':'米', 'HPPerSecond':'HP/秒'}


def label(text):
    return (text or {}).get('zh') or (text or {}).get('embedded') or '名称待确认'


def display(value, attr, change=False):
    if value is None:
        return '待确认'
    v = Decimal(str(value)) * (100 if attr['bonus']=='Percentage' else 1)
    # Native bonuses and final values are kept at full precision in records.json.
    # Apply display rounding in the attribute's UI unit only at the Reader boundary.
    rounding = {'Ceiling':('1',ROUND_CEILING),'Floor':('1',ROUND_FLOOR),'Nearest':('1',ROUND_HALF_UP),
                'NearestHalf':('.5',ROUND_HALF_UP),'NearestTenth':('.1',ROUND_HALF_UP)}
    if attr['rounding'] != 'None':
        step, method = rounding[attr['rounding']]
        step = Decimal(step)
        v = (v/step).quantize(Decimal(1),rounding=method)*step
    places = attr['decimals']
    v = v.quantize(Decimal(1).scaleb(-places),rounding=ROUND_HALF_UP)
    if change:
        number = format(v,'f')
        if '.' in number:
            number = number.rstrip('0').rstrip('.')
    else:
        number = f'{v:,.{places}f}'
    return ('+' if v>0 and (change or attr['sign']) else '')+number


def unit(attr):
    return '%' if attr['bonus']=='Percentage' else UNITS[attr['unit']]


def controls(rows):
    return [dict(name=label(r['action']), category=label(r['category']) if r['category'] else '',
                 prompt=(r['keyboard'] or {}).get('zh') or '') for r in rows if r['input'] in ('All','KeyboardMouse')]


def mod_bonuses(item, attrs, settings):
    def name(uid):
        return label(attrs[uid]['label']).rstrip('：: ')
    lines = []
    for bonus in item.get('fixed_bonuses',[]):
        uid = bonus['attribute']
        lines.append(display(bonus['value'],attrs[uid],True)+unit(attrs[uid])+' '+name(uid))
    groups = {}
    for quality, slots in (item['qualities'] or {}).items():
        layout = tuple(tuple((uid,constant_roll(slot,uid,quality,settings)) for uid in roll_attributes(slot,settings['pools']))
                       for slot in slots)
        groups.setdefault(layout,[]).append(quality)
    colors = {'Grey':'灰色','Green':'绿色','Blue':'蓝色','Purple':'紫色','Orange':'橙色'}
    for layout,qualities in groups.items():
        prefix = '、'.join(colors.get(q,q) for q in qualities)+'品质 · ' if len(groups)>1 else ''
        for options in layout:
            effect = '、'.join((display(value,attrs[uid],True)+unit(attrs[uid])+' ' if value is not None else '')+name(uid)
                              for uid,value in options) or '词条待确认'
            lines.append(prefix+effect)
    return lines


def aliases(family, variant):
    """Only expose alternate entrances with a full name in the native Chinese text."""
    name, group = label(variant['name']), label(family['name'])
    names = set()
    boo = label(variant['boo_name'])
    if boo != name:
        names.add(boo)
    start = re.match(r'^<color name="orange">([^<]+)</color>(.*)',variant['description']['zh'])
    if start:
        term, after = start.groups()
        if after.startswith(group):
            names.add(term+group)
        elif term.endswith(group) or term==name and group in name:
            names.add(term)
    if group in name:
        names.add(name)
    return sorted(names)


def mode_table(v, mode, attrs):
    tiers = v['tiers']
    native = tiers['pvp_override'] if mode=='pvp' and tiers['pvp_override'] is not None else tiers['pve']
    values = v['stats']['values'][mode]
    rows = native[:len(values)-1]
    columns = list(dict.fromkeys(k for r in rows for k in r['effects']))
    def bonuses(row, uid):
        a = attrs[uid]
        return ' / '.join(display(value,a,True)+unit(a) for value in row['effects'].get(uid,[])) or '—'
    stats = []
    for col,uid in enumerate(v['stats']['attributes']):
        a = attrs[uid]
        stats.append(dict(uid=uid,name=label(a['label']),unit=unit(a),
                          values=[display(row[col],a) for row in values]))
    return dict(stats=stats, columns=[label(attrs[u]['label']) for u in columns],
                rows=[['—' for _ in columns]]+[[bonuses(r,u) for u in columns] for r in rows],
                talents=[[dict(id=t['uid'].lower(),name=label(t['name']),description=t['description'])
                          for t in r['talents']] for r in rows])


def projection(records, entries, expertise_cap):
    assets = {r['id']:r['title'].split(':',1)[1] for r in entries if r['kind']=='assets'}
    pages = {r['related_entity']:r for r in entries if r['kind']=='pages' and r.get('related_entity')}
    catalog, sections, nav_labels, redirects = {}, {}, [], {}
    attrs = records['attributes']
    meter = records['tier_meter']
    def css_color(rgba):
        return 'rgba('+','.join(str(round(x*255)) for x in rgba[:3])+','+str(rgba[3])+')'
    meter_style = ('--td2-tier-aspect:'+str(meter['width'])+'/'+str(meter['height'])+
                   ';--td2-tier-filled:'+css_color(meter['equipped'])+';--td2-tier-empty:'+css_color(meter['empty']))
    for id,f in records['families'].items():
        page = pages[id]['title']
        key = f['uid'].lower()
        family = dict(name=label(f['name']), english=f['platform_name']['en'].strip(), banner=assets[f['banner_ref']],
                      symbol=assets[f['symbol_ref']], page=page, order=len(catalog)+1,
                      expertise_cap=expertise_cap, meter_style=meter_style,
                      variants=[], mods=[], skins=[], controls=controls(f['controls']))
        catalog[id] = family
        nav_labels.append((key,'[['+page+'|'+family['name']+']]'))
        sections[key] = []
        for v in f['variants']:
            name = label(v['name'])
            uid = v['uid'].lower()
            specialization = v.get('specialization')
            icon = assets[v['symbol_ref']]
            status = [label(r['name']) for r in v['status']]
            expertise = []
            for e in v['expertise']:
                a,b,c = e['coefficients']
                if a or c or e['type']!='UpgradeBonusType_Percentage' or e['minimum']!=1 or e['maximum']!=-1:
                    raise ValueError('New expertise formula requires review: '+uid)
                expertise.append(dict(value=f'{b*100:+g}%',name=label(attrs[e['attribute']]['label'])))
            overview = dict(id=uid, name=name, english=v['name']['en'].strip(), icon=icon, art=assets[v['art_ref']],
                            aliases=[a for a in aliases(f,v) if a!=name],
                            description=richtext(v['description']['zh']), status=status, expertise=expertise,
                            controls=controls(v['controls']), modes={m:mode_table(v,m,attrs) for m in ('pve','pvp')})
            for m,data in overview['modes'].items():
                native = v['tiers']['pvp_override'] if m=='pvp' and v['tiers']['pvp_override'] is not None else v['tiers']['pve']
                data['segments'] = len(native)-meter['excluded_unlocks']
            if specialization:
                overview.update(spec=label(specialization['name']), spec_icon=assets[specialization['asset_ref']])
                overview['source'] = dict(icon=overview['spec_icon'],text=overview['spec']+' · 专长树')
            elif v.get('mission'):
                text = '任务 · '+label(v['mission']['name'])
                if v.get('campaign'):
                    text += '（主要目标 · '+label(v['campaign']['name'])+'）'
                overview['source'] = dict(text=text)
            elif v.get('guardian'):
                boss = v['guardian']
                overview['source'] = dict(text=label(boss['area'])+' · 击败守护者「'+label(boss['name'])+'」')
            elif v.get('campaign'):
                overview['source'] = dict(text='主要目标 · '+label(v['campaign']['name']))
            elif v['cost'] and v['cost']['amount'] and not (v['expansion'] or v['specialization_only']):
                cost = v['cost']
                overview['source'] = dict(prefix='军需官 · 完成技能解锁任务后，解锁平台时可任选一个分支。追加分支消耗 ',
                                          icon=assets[cost['asset_ref']],
                                          text=label(cost['name'])+' × '+str(cost['amount']))
            else:
                overview['source'] = dict(text='获取方式待确认')
            family['variants'].append(overview)
            sections[key].append(dict(name=name,target=page+'#'+name,icon=icon,slot_icon=overview.get('spec_icon','')))
            redirects['skill-variant-'+uid] = '#REDIRECT [['+page+'#'+name+']]\n'
        for slot in f['sockets']:
            if slot['slot']=='SkillSkin':
                continue
            family['mods'].append(dict(name=' / '.join(label(t) for t in slot['names']),
                attributes=[dict(name=label(attrs[u]['label']).rstrip('：: '), variants=[v.lower() for v in linked])
                            for u,linked in slot['panel_links'].items()],
                models=[dict(name=label(m['name']), bonuses=mod_bonuses(m,attrs,records['attachments']),
                             spec=label(m['specialization']['name']) if m['specialization'] else '',
                             spec_icon=assets[m['specialization']['asset_ref']] if m['specialization'] else '')
                        for m in slot['mods']]))
        family['skins'] = [dict(name=label(s['name']),image=assets[s['asset_ref']]) for s in f['skins']]
    nav = markup(sections, section_labels=nav_labels, grouped=(), label='技能导航', image_size=None, watermark_size=None)
    nav = nav.replace('class="td2-navbox"', 'class="td2-navbox td2-skill-nav" data-anchor-current="true"',1)
    return catalog, nav, redirects


def generated(root, records, registry):
    catalog, nav, redirects = projection(records,registry['entries'],load_base_rules(root)['expertise']['max_level'])
    # Use the equipment Catalog's Lua 5.1 serializer, including control character escapes.
    serializer = "let s='';process.stdin.setEncoding('utf8').on('data',v=>s+=v).on('end',()=>process.stdout.write(require('./tools/equipment/catalog.cjs').lua(JSON.parse(s))));"
    lua = subprocess.run(['node','-e',serializer],cwd=root,input=json.dumps(catalog,ensure_ascii=False),
                         capture_output=True,encoding='utf8',check=True).stdout
    out = {'wiki/modules/TD2技能映射.lua':'return '+lua+'\n',
           'wiki/templates/TD2技能导航.wiki':'<noinclude>技能族与变体导航。</noinclude><includeonly>'+nav+'</includeonly>\n'}
    for r in registry['entries']:
        if r['kind']=='redirects' and r.get('generator')==OWNER:
            if r['id'].startswith('skill-alias-'):
                uid = r['id'].split('-')[2]
                primary = next(v for v in catalog[r['related_entity']]['variants'] if v['id']==uid)
                out[r['source']] = '#REDIRECT [['+catalog[r['related_entity']]['page']+'#'+primary['name']+']]\n'
            else:
                out[r['source']] = redirects.pop(r['id'])
    if redirects:
        raise ValueError('Unregistered skill variant entrances')
    return out


def check_catalog(records, registry, root):
    entries = {r['id']: r for r in registry['entries']}
    families = records['families']
    destinations = {r.get('related_entity'): r for r in entries.values() if r['kind']=='pages'}
    variants = set()
    media = records['media']
    if set(entries['skill-data']['asset_relationships']) != media.keys():
        raise ValueError('Skill artwork registration is incomplete')
    for key,graphic in media.items():
        entry=entries[key]
        if entry.get('generator')!=OWNER or entry.get('content_sha256')!=graphic['sha256']:
            raise ValueError('Unreviewed skill artwork '+key)
    for key,family in families.items():
        page=destinations[key]
        calls = [node[0] for node in segments(active_wikitext((root/page['source']).read_text('utf8')))
                 if isinstance(node,tuple) and node[0][0].strip()=='技能信息']
        bindings = [arg[1].strip() for call in calls for part in call[1:]
                    if (arg:=named_argument(part)) and arg[0].strip()=='资料ID']
        if (key!='skill_family:'+family['uid'].lower() or page['ownership']!='manual'
                or len(calls)!=1 or bindings!=[key]):
            raise ValueError('Skill page identity mismatch '+key)
        names = [label(v['name']) for v in family['variants']]
        if not names or len(names)!=len(set(names)):
            raise ValueError('Ambiguous skill variant anchors in '+key)
        for v in family['variants']:
            if v['uid'] in variants:
                raise ValueError('Duplicate skill variant '+v['uid'])
            variants.add(v['uid'])
            attributes = v['stats']['attributes']
            if not attributes or len(attributes)!=len(set(attributes)):
                raise ValueError('Skill panel identities changed '+v['uid'])
            for mode,table in v['stats']['values'].items():
                tiers = v['tiers']['pvp_override'] if mode=='pvp' and v['tiers']['pvp_override'] is not None else v['tiers']['pve']
                if (len(table) not in (7,8) or len(tiers)<len(table)-1
                        or any(len(row)!=len(attributes) for row in table)):
                    raise ValueError('Incomplete skill mode matrix '+v['uid']+' '+mode)


def generate(root,check=False):
    registry = raw_json(root/'publishing/registry.json')
    records = raw_json(root/RECORDS)
    check_catalog(records,registry,root)
    outputs = generated(root,records,registry)
    for e in registry['entries']:
        if e.get('generator')==OWNER and e['kind']!='assets' and e['source'] not in outputs:
            raise ValueError('Orphaned skill target ' + e['source'])
    return apply(plan(root,outputs,registry,{k:OWNER for k in outputs}),check)
