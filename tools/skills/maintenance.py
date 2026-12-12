"""Accept a reviewed native candidate, preserving manual pages and frozen addresses."""
import json
import os
import tempfile
from pathlib import Path

from tools.generation import plan
from tools.equipment.admission import Admission
from tools.publish.bundle import safe_path, stable_filename, title_key
from .catalog import OWNER, RECORDS, collect, digest, encode
from .projection import aliases, family_page_id, generated


def row(key,kind,path,title,ns,entity=None,generated=False):
    base = dict(id=key,kind=kind,source=path,title=title,namespace=ns,related_entity=entity,
                ownership='generated' if generated else 'manual',change_reason='技能资料与 Reader。',asset_relationships=[])
    if generated:
        base['generator'] = OWNER
    return base


def enroll(records,media,registry,root):
    admission = Admission.load(root)
    entries = {r['id']:r for r in registry['entries']}
    titles = {title_key(r['title'],r['namespace']):r['id'] for r in entries.values()}
    paths = {r['source'].casefold():r['id'] for r in entries.values()}
    writes = {}
    def register(item, seed=None):
        key = item['id']
        if key in entries:
            current = entries[key]
            for field in ('kind','namespace','related_entity','ownership','generator'):
                if current.get(field) != item.get(field):
                    raise ValueError('Skill registration conflict: '+key)
            if seed and not (root/current['source']).is_file():
                raise ValueError('Missing manually maintained page '+current['source'])
            return current
        address = title_key(item['title'],item['namespace'])
        path = safe_path(root,item['source'])
        if item['source'].casefold() in paths or address in titles:
            raise ValueError('Skill address already registered: '+item['title'])
        if path.exists() and (seed is not None or item['ownership']=='generated'):
            raise ValueError('Existing unregistered skill target '+item['source'])
        if seed is not None:
            writes[item['source']] = seed.encode()
        paths[item['source'].casefold()] = titles[address] = key
        registry['entries'].append(item)
        entries[key] = item
        return item
    reader = register(row('skill-reader','modules','wiki/modules/TD2技能.lua','Module:TD2技能',828))
    reader['asset_relationships'] = ['project-ui-proficient','td2-state-blue','td2-state-red','td2-state-yellow']
    register(row('skill-info','templates','wiki/templates/技能信息.wiki','模板:技能信息',10))
    mapping = register(row('skill-data','modules','wiki/modules/TD2技能映射.lua','Module:TD2技能映射',828,generated=True))
    register(row('skill-navigation','templates','wiki/templates/TD2技能导航.wiki','模板:TD2技能导航',10,generated=True))
    register(row('skill-index','pages','wiki/pages/skills/skill-index.wiki','游戏资料/技能',0),
             '__NOTOC__\n{{TD2技能导航|索引=1}}\n')
    for id,f in records['families'].items():
        title = '技能/'+admission.name(f['uid'],f['name'].get('zh'),f['name'].get('en'))
        page_id = family_page_id(f)
        page = register(row(page_id,'pages','wiki/pages/skills/'+stable_filename(page_id,'.wiki'),title,0,id),
                        '{{技能信息\n|资料ID='+id+'\n}}\n')
        for v in f['variants']:
            # A qualified variant entrance also covers names shared by different skills.
            name = page['title']+'/'+admission.name(v['uid'],v['name'].get('zh'),v['name'].get('en'))
            variant_id = 'skill-variant-'+v['uid'].lower()
            register(row(variant_id,'redirects','wiki/redirects/skills/'+stable_filename(variant_id,'.wiki'),name,0,id,True))
            for alias in aliases(f,v):
                alias_id = 'skill-alias-'+v['uid'].lower()+'-'+digest(alias.encode())[:12]
                register(row(alias_id,'redirects','wiki/redirects/skills/'+stable_filename(alias_id,'.wiki'),alias,0,id,True))
    for key,e in media.entries.items():
        filename = e['candidate']
        asset = row(key,'assets','assets/skills/'+filename,'File:'+filename,6,generated=True)
        asset.update(naming=dict(scheme='td2-en-v1',category=e['category'],subtype=e['subtype'],english_label=e['english_label'],
                         evidence=[e['source']]+([e['sheet']+'#'+e['sprite_name']] if 'sheet' in e else []),status='ready'),
                     content_sha256=e['sha256'])
        entry = register(asset)
        target = safe_path(root,entry['source'])
        if target.is_file() and digest(target.read_bytes()) not in (entry['content_sha256'],e['sha256']):
            raise ValueError('Skill asset has local edits: '+key)
        entry['content_sha256'] = e['sha256']
        writes[entry['source']] = media.payloads[key]
    mapping['asset_relationships'] = sorted(media.entries)
    outputs = generated(root,records,registry)
    for name,_,content,_ in plan(root,outputs,registry,{k:OWNER for k in outputs}):
        writes[name] = content
    return writes


def replace(path, content):
    path.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as f:
        stage = Path(f.name)
        try:
            f.write(content)
        except BaseException:
            f.close()
            stage.unlink(missing_ok=True)
            raise
    try:
        os.replace(stage,path)
    finally:
        stage.unlink(missing_ok=True)


def accept(root, directory):
    review = json.loads((directory/'review.json').read_bytes())
    if review.get('status')=='unavailable':
        raise ValueError('Incomplete skill review: '+review['reason'])
    path = root/RECORDS
    old = path.read_bytes() if path.exists() else b'{}'
    records, media = collect(root)
    content = encode(records)
    if (review['representative'] or review['base_sha256'] != digest(old)
            or review['candidate_sha256'] != digest(content) or content != (directory/'records.json').read_bytes()):
        raise ValueError('Skill review no longer matches the maintained catalog or current native inputs')
    previous = json.loads(old)
    def identities(data):
        return {x['uid'] for f in data.get('families',{}).values() for x in
                [f,*f['variants'],*f['skins'],*(m for t in f['sockets'] for m in t['mods'])]}
    if identities(previous)-identities(records):
        raise ValueError('Missing previously reviewed skill identity; kept the current catalog')
    def unknown(data):
        return {(r['variant'],r['mode'],r['attribute']) for r in data.get('unavailable',[])}
    if previous and unknown(records)-unknown(previous):
        raise ValueError('New unresolved panel dependency; kept the current catalog')
    registry_file = 'publishing/registry.json'
    prior_registry = (root/registry_file).read_bytes()
    registry = json.loads(prior_registry)
    writes = enroll(records,media,registry,root)
    writes[RECORDS] = content
    writes[registry_file] = encode(registry)
    originals = {}
    for name in writes:
        target = safe_path(root,name)
        if (root/name).is_symlink() or target.is_dir():
            raise ValueError('Unsafe skill target '+name)
        originals[name] = target.read_bytes() if target.exists() else None
    if originals[registry_file]!=prior_registry or (originals[RECORDS] or b'{}')!=old:
        raise ValueError('Skill sources changed during review')
    applied = []
    try:
        for name,data in writes.items():
            if originals[name] == data:
                continue
            target = root/name
            if (target.read_bytes() if target.exists() else None)!=originals[name]:
                raise ValueError('Concurrent change to '+name)
            replace(target,data)
            applied.append(name)
    except BaseException:
        for name in reversed(applied):
            target = root/name
            if target.read_bytes()==writes[name]:
                if originals[name] is None:
                    target.unlink()
                else:
                    replace(target,originals[name])
        raise
    return len(applied)
