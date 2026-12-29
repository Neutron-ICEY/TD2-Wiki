"""Compact Reader projection of the reviewed catalog. The browser selects precomputed rows."""
from decimal import Decimal, ROUND_CEILING, ROUND_FLOOR, ROUND_HALF_UP
import json
import re
import subprocess
from tools.brand_sets.equipment import load_base_rules
from tools.brand_sets.navbox import index_title, markup
from tools.brand_sets.dependencies import active_wikitext
from tools.equipment.admission import Admission, fragment
from tools.equipment.native import richtext
from tools.equipment.wikitext import named_argument, segments
from tools.generation import plan, apply
from tools.identity import raw_json
from .attachments import roll_values
from .catalog import OWNER, RECORDS, ROOT

UNITS = {'Value':'', 'HP':'HP', 'Seconds':'秒', 'Meters':'米', 'HPPerSecond':'HP/秒'}
# Some Value entries feed typed timers, radii, angles or multipliers. The
# catalog retains the dictionary's original type and the consuming sources.
VALUE_UNITS = {
    'pulse_howl_cooldown_Final':'秒', 'pulse_howl_mark_radius_Final':'米',
    'pulse_howl_mark_duration_Final':'秒', 'pulse_howl_shock_duration_Final':'秒',
    'pulse_banshee_coneWidth_Final':'°', 'shield_buff_radius_Final':'°',
    'pvp_ui_shield_ballistic_damage_taken_final':'倍', 'pvp_ui_shield_rifle_damage_taken_final':'倍',
    'pvp_ui_shield_ricochet_damage_taken_final':'倍',
    'firefly_platform_speed_Final':'倍', 'drone_bombardier_bomb_radius_flat_Bonus':'米',
}


def label(text):
    return (text or {}).get('zh') or (text or {}).get('embedded') or (text or {}).get('en') or '—'


def family_page_id(family):
    return 'skill-family-'+family['uid'].lower()


def display(value, attr, change=False):
    if value is None:
        return '—'
    v = Decimal(str(value)) * (100 if attr['bonus']=='Percentage' else 1)
    # Native bonuses and final values are kept at full precision in records.json.
    # Apply display rounding in the attribute's UI unit only at the Reader boundary.
    rounding = {'Ceiling':('1',ROUND_CEILING),'Floor':('1',ROUND_FLOOR),'Nearest':('1',ROUND_HALF_UP),
                'NearestHalf':('.5',ROUND_HALF_UP),'NearestTenth':('.1',ROUND_HALF_UP)}
    if attr['rounding'] != 'None':
        step, method = rounding[attr['rounding']]
        step = Decimal(step)
        v = (v/step).quantize(Decimal(1),rounding=method)*step
    timed_or_distance = unit(attr) in ('秒','米') and attr['key']!='pulse_howl_mark_radius_Final'
    places = max(attr['decimals'], 1 if not change and timed_or_distance else 0)
    v = v.quantize(Decimal(1).scaleb(-places),rounding=ROUND_HALF_UP)
    if change:
        number = format(v,'f')
        if '.' in number:
            number = number.rstrip('0').rstrip('.')
    else:
        number = f'{v:,.{places}f}'
    return ('+' if v>0 and (change or attr['sign']) else '')+number


def unit(attr):
    if attr['bonus']=='Percentage':
        return '%'
    return UNITS[attr['unit']] or VALUE_UNITS.get(attr['key'],'')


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
    qualities = item['qualities'] or {}
    orange = roll_values(qualities.get('Orange',[]),'Orange',settings)
    def formatted(uid, value):
        return display(value,attrs[uid])+unit(attrs[uid])
    for uid,(low,high) in orange.items():
        lo, hi = formatted(uid,low), formatted(uid,high)
        lines.append((lo if lo==hi else lo+' 至 '+hi)+' '+name(uid))

    # Preserve lower-quality fixed counts such as the hive's +1/+2/+3 charges.
    for quality,color in [('Grey','灰色'),('Green','绿色'),('Blue','蓝色'),('Purple','紫色')]:
        counts = []
        for uid,(low,high) in roll_values(qualities.get(quality,[]),quality,settings).items():
            if low==high and uid in orange and orange[uid][0]==orange[uid][1] and low!=orange[uid][0]:
                counts.append(formatted(uid,low)+' '+name(uid))
        if counts:
            lines.append(color+'品质 · '+'、'.join(counts))
    return lines


def aliases(family, variant):
    """Only expose alternate entrances with a full name in the native Chinese text."""
    name, group = variant['name'].get('zh'), family['name'].get('zh')
    if not name or not group:
        return []
    names = set()
    boo = variant['boo_name'].get('zh')
    if boo and boo != name:
        names.add(boo)
    start = re.match(r'^<color name="orange">([^<]+)</color>(.*)',variant['description'].get('zh') or '')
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
    effects = [{uid:display(effect['value'],attrs[uid],True)+unit(attrs[uid])
                for uid,effect in row['effects'].items()} for row in rows]
    columns = list(dict.fromkeys(uid for cells in effects for uid in cells))
    stats = []
    for col,uid in enumerate(v['stats']['attributes']):
        a = attrs[uid]
        stats.append(dict(uid=uid,name=label(a['label']),unit=unit(a),
                          values=[display(row[col],a) for row in values]))
    headings = [label(attrs[u]['label']) for u in columns]
    # Burster's exclusive and platform-wide bonuses feed two different terms of
    # the same final target count. The dictionary gives both the same UI label.
    scopes = {'firefly_magnetic_maxTargets_flat_Bonus':label(v['name']),
              'firefly_platform_maxTargets_flat_Bonus':'平台'}
    headings = [text+'（'+scopes[attrs[u]['key']]+'）' if headings.count(text)>1 and attrs[u]['key'] in scopes else text
                for text,u in zip(headings,columns)]
    if len(headings)!=len(set(headings)):
        raise ValueError('Unqualified tier columns in '+v['uid'])
    result = dict(stats=stats, columns=headings,
                  rows=[['—' for _ in columns]]+[[cells.get(key,'—') for key in columns] for cells in effects],
                  talents=[[dict(id=t['uid'].lower(),name=label(t['name']),description=t['description'])
                            for t in r['talents']] for r in rows])
    return result


def projection(records, entries, expertise_cap, *, admission=None):
    if admission is None:
        admission = Admission.load(ROOT)
    assets = {r['id']:r['title'].split(':',1)[1] for r in entries if r['kind']=='assets'}
    pages = {r['id']:r for r in entries if r['kind']=='pages'}
    catalog, sections, nav_labels, redirects = {}, {}, [], {}
    attrs = records['attributes']
    meter = records['tier_meter']
    def css_color(rgba):
        return 'rgba('+','.join(str(round(x*255)) for x in rgba[:3])+','+str(rgba[3])+')'
    meter_style = ('--td2-tier-aspect:'+str(meter['width'])+'/'+str(meter['height'])+
                   ';--td2-tier-filled:'+css_color(meter['equipped'])+';--td2-tier-empty:'+css_color(meter['empty']))
    for id,f in records['families'].items():
        page = pages[family_page_id(f)]['title']
        key = f['uid'].lower()
        family_name=admission.name(f['uid'],f['name'].get('zh'),f['name'].get('en'))
        family = dict(name=family_name, english=f['platform_name']['en'].strip(), banner=assets[f['banner_ref']],
                      page=page, tier_note_id=key+'-tiers', mod_level=records['attachments']['level'],
                      expertise_cap=expertise_cap, meter_style=meter_style,
                      variants=[], mods=[], skins=[], controls=controls(f['controls']))
        if admission.marker(f['uid']):
            family['untranslated']=True
        catalog[id] = family
        nav_labels.append((key,'[['+page+'|'+family['name']+']]'))
        sections[key] = []
        anchors = set()
        by_uid = {v['uid']:v for v in f['variants']}
        for v in f['variants']:
            name = admission.name(v['uid'],v['name'].get('zh'),v['name'].get('en'))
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
            actions = list(v['controls'])
            if 'deployment_controls' in v:
                deployment = v['deployment_controls']
                donor = {r['action']['guid']:r for r in by_uid[deployment['variant']]['controls']}
                actions.extend(donor[guid] for guid in deployment['actions'])
            anchor = fragment(name)
            variant_aliases = {fragment(text) for text in (*aliases(f,v), *admission.legacy_anchors(v['uid']))}
            fragment_ids = variant_aliases | {anchor}
            if anchors & fragment_ids:
                raise ValueError('Ambiguous skill variant anchors in '+id)
            anchors.update(fragment_ids)
            overview = dict(id=uid, name=name, english=v['name']['en'].strip(), icon=icon,
                            aliases=sorted(variant_aliases-{anchor}),
                            description=richtext(v['description'].get('zh') or v['description'].get('en') or ''), status=status, expertise=expertise,
                            controls=controls(actions), modes={m:mode_table(v,m,attrs) for m in ('pve','pvp')})
            if anchor != name:
                overview['anchor'] = anchor
            if admission.marker(v['uid']):
                overview['untranslated']=True
            for m,data in overview['modes'].items():
                native = v['tiers']['pvp_override'] if m=='pvp' and v['tiers']['pvp_override'] is not None else v['tiers']['pve']
                data['segments'] = len(native)-meter['excluded_unlocks']
            if specialization:
                overview.update(spec=label(specialization['name']), spec_icon=assets[specialization['asset_ref']])
                overview['source'] = dict(icon=overview['spec_icon'],text=overview['spec']+' · 专长树')
            elif v.get('pickup'):
                action = re.sub(r'^<gameaction src=\{0\}>\s*','',label(v['pickup']['action']))
                overview['source'] = dict(text='任务 · '+label(v['pickup']['mission_name'])+'，'+action+name)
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
                overview['source'] = dict(text='—')
            family['variants'].append(overview)
            sections[key].append(dict(name=name,target=page+'#'+anchor,icon=icon,slot_icon=overview.get('spec_icon','')))
            redirects['skill-variant-'+uid] = '#REDIRECT [['+page+'#'+anchor+']]\n'
        for slot in f['sockets']:
            if slot['slot']=='SkillSkin':
                continue
            models = [m for m in slot['mods'] if m.get('availability') not in ('developer_item','developer_cache')]
            for model in models:
                admission.check(model['uid'], label(model['name']), scope='skill_mods')
            family['mods'].append(dict(name=' / '.join(label(t) for t in slot['names']),
                attributes=[dict(name=label(attrs[u]['label']).rstrip('：: '), variants=[v.lower() for v in linked],
                                 **({'inactive':True,'note_id':u.lower()} if u in slot.get('inactive_attributes',[]) else {}))
                            for u,linked in slot['panel_links'].items()],
                models=[dict(name=label(m['name']), bonuses=mod_bonuses(m,attrs,records['attachments']),
                             availability=m.get('availability',''),
                             spec=label(m['specialization']['name']) if m['specialization'] else '',
                             spec_icon=assets[m['specialization']['asset_ref']] if m['specialization'] else '')
                        for m in models]))
        for skin in f['skins']:
            admission.check(skin['uid'], label(skin['name']), scope='skill_skins')
        family['skins'] = [dict(name=label(s['name']),image=assets[s['asset_ref']]) for s in f['skins']]
    nav = markup(sections, section_labels=nav_labels, grouped=(), label='技能导航', image_size=None, watermark_size=None,
                 index=index_title(entries, 'skill-index'))
    nav = nav.replace('class="td2-navbox"', 'class="td2-navbox td2-skill-nav" data-anchor-current="true"',1)
    return catalog, nav, redirects


def generated(root, records, registry):
    entries = {r['id']:r for r in registry['entries']}
    catalog, nav, redirects = projection(records,entries.values(),load_base_rules(root)['expertise']['max_level'],
                                         admission=Admission.load(root))
    # Use the equipment Catalog's Lua 5.1 serializer, including control character escapes.
    serializer = "let s='';process.stdin.setEncoding('utf8').on('data',v=>s+=v).on('end',()=>process.stdout.write(require('./tools/equipment/catalog.cjs').lua(JSON.parse(s))));"
    lua = subprocess.run(['node','-e',serializer],cwd=root,input=json.dumps(catalog,ensure_ascii=False),
                         capture_output=True,encoding='utf8',check=True).stdout
    out = {entries['skill-data']['source']:'return '+lua+'\n',
           entries['skill-navigation']['source']:'<noinclude>技能族与变体导航。</noinclude><includeonly>'+nav+'</includeonly>\n'}
    qualified = set()
    for r in entries.values():
        if r['kind']=='redirects' and r.get('generator')==OWNER:
            if r['id'].startswith('skill-alias-'):
                uid = r['id'].split('-')[2]
                key = 'skill-variant-'+uid
                if entries[key]['related_entity']!=r['related_entity']:
                    raise ValueError('Skill alias and variant have different families: '+r['id'])
            else:
                key=r['id']
                qualified.add(key)
            out[r['source']] = redirects[key]
    if qualified!=redirects.keys():
        raise ValueError('Unregistered skill variant entrances')
    return out


def check_catalog(records, registry, root):
    entries = {r['id']: r for r in registry['entries']}
    families = records['families']
    variants = set()
    media = records['media']
    if set(entries['skill-data']['asset_relationships']) != media.keys():
        raise ValueError('Skill artwork registration is incomplete')
    for key,graphic in media.items():
        entry=entries[key]
        if entry.get('generator')!=OWNER or entry.get('content_sha256')!=graphic['sha256']:
            raise ValueError('Unreviewed skill artwork '+key)
    for key,family in families.items():
        page=entries[family_page_id(family)]
        calls = [node[0] for node in segments(active_wikitext((root/page['source']).read_text('utf8')))
                 if isinstance(node,tuple) and node[0][0].strip()=='技能信息']
        bindings = [arg[1].strip() for call in calls for part in call[1:]
                    if (arg:=named_argument(part)) and arg[0].strip()=='资料ID']
        if (key!='skill_family:'+family['uid'].lower() or page['kind']!='pages' or page['related_entity']!=key or page['ownership']!='manual'
                or len(calls)!=1 or bindings!=[key]):
            raise ValueError('Skill page identity mismatch '+key)
        names = [label(v['name']) for v in family['variants']]
        if not names or len(names)!=len(set(names)):
            raise ValueError('Ambiguous skill variant anchors in '+key)
        for v in family['variants']:
            registration=entries['skill-variant-'+v['uid'].lower()]
            if registration['kind']!='redirects' or registration['related_entity']!=key or registration.get('generator')!=OWNER:
                raise ValueError('Skill variant registration mismatch '+v['uid'])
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
