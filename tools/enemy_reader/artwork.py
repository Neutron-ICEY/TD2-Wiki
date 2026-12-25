"""Registered artwork for the 2D atlas. Shared views keep separate NPC and pin identities."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import re

from tools.brand_sets.equipment import asset_image_name
from tools.identity import ROOT, raw_json
from tools.publish.bundle import require, title_key
from tools.publish.distribution import asset_reasons, load
from . import add_work_argument

FRAME = (1080,768)
SOURCE = 'data/enemies/appearances.json'
GEN = 'tools.enemy_reader.artwork@v1'
SHEETS = {'initial.png':'ui-enemy-navigation', 'classes.png':'ui-enemy-classes',
          'devices.png':'ui-enemy-devices','looter.png':'ui-enemy-looter'}
DEVICE = 'TD2-UI-EnemyDevices-Icon.png'
LOOTER = 'TD2-UI-EnemyLooter-Icon.png'
MODULE = 'wiki/modules/TD2敌人图鉴.lua'
ARTICLE = 'wiki/pages/enemies/敌人图鉴.wiki'


def views(plan):
    models = plan['models']
    for alias, owner in plan['shared'].items():
        a, b = models[alias], models[owner]
        require(a['frames'] == b['frames'] == 1 and a['glb_sha256'] == b['glb_sha256']
                and owner not in plan['shared'] and alias != owner, 'Invalid shared view '+alias)
    for key, model in models.items():
        owner = plan['shared'].get(key, key)
        token = owner.lower().replace('_','-')
        require(model['frames'] in (1,8) and model['uids'] and model['root'], 'Invalid view '+key)
        for i in range(model['frames']):
            yield f'art/{key}/{i}.webp', f'enemy-view-{token}-{i}', owner, 'View', f'Angle{i*45:03}'
        if model['parts']:
            require(key == owner, 'Shared part state '+key)
            yield f'art/{key}/parts.webp', 'enemy-parts-'+token, owner, 'PartsAtlas', ''


def references(plan):
    return {**{'icons/'+name:ref for name,ref in SHEETS.items()},
            **{path:ref for path,ref,*_ in views(plan)}}


def render(root, work):
    plan = raw_json(root/SOURCE)
    hd = raw_json(work/'hd/manifest.json')
    require(tuple(hd['size'])==FRAME,'Review atlas frame dimensions')
    require(plan['build']==hd['build'] and set(hd['models'])==set(plan['models']), 'Stale atlas artwork')
    registry = raw_json(root/'publishing/registry.json')
    retained = [e for e in registry['entries'] if e.get('generator')!=GEN]
    registered = {e['id']:e for e in retained}
    previous = {e['id']:e for e in registry['entries'] if e.get('generator')==GEN}
    files, entries = {}, {}

    def add(key, title, kind, ns, source, deps=(), **fields):
        require(key not in registered and key not in entries, 'Duplicate atlas identity '+key)
        entries[key] = dict(id=key,kind=kind,title=title,namespace=ns,source=source,ownership='generated',
                            generator=GEN,related_entity=None,asset_relationships=list(deps),
                            change_reason='敌人图鉴',**fields)

    def image(ref, name, category, label, body, evidence):
        source = 'assets/enemies/'+name
        require(source not in files, 'Duplicate visual name '+name)
        files[source] = body
        add(ref,'File:'+name,'assets',6,source,
            naming=dict(scheme='td2-en-v1',category=category,subtype=None,english_label=label,
                        evidence=evidence,status='ready'),content_sha256=sha256(body).hexdigest())

    for key,filename,label in [('devices.png',DEVICE,'Enemy Devices'),('looter.png',LOOTER,'Enemy Looter')]:
        sprite = (root/'assets/enemies'/filename).read_bytes()
        require(sha256(sprite).hexdigest()==plan['sprites'][key], 'Changed sprite '+key)
        image(SHEETS[key],filename,'UI',label,sprite,[SOURCE+'#sprites','tools/enemy_reader/sprites.py'])
    for name in ('initial.png','classes.png'):
        entry = registered[SHEETS[name]]
        require(sha256((root/entry['source']).read_bytes()).hexdigest()==entry['content_sha256']==plan['sprites'][name],
                'Changed navigation sprite '+name)
    expected = set()
    for path, ref, owner, usage, angle in views(plan):
        _, key, local = path.split('/')
        body = (work/'hd'/key/local).read_bytes()
        expected.add((key,local))
        require(sha256(body).hexdigest()==hd['models'][key]['files'][local], 'Changed render '+path)
        if owner!=key:
            require(body==(work/'hd'/owner/local).read_bytes(), 'Shared view changed '+key)
            continue
        name = asset_image_name('Enemy',angle or owner,usage,'webp',owner=owner if angle else '')
        image(ref,name,'Enemy',owner,body,[SOURCE+'#models/'+owner])
    require(expected=={(k,f) for k,v in hd['models'].items() for f in v['files']}, 'Unexpected art inventory')
    require(len({e['content_sha256'] for e in entries.values()})==len(entries), 'Review duplicate view identities')
    media = references(plan)
    add('enemy-atlas-reader','Module:TD2敌人图鉴','modules',828,MODULE,[media['art/cle_tank/0.webp']])
    add('enemy-atlas','敌人图鉴','pages',0,ARTICLE,sorted(set(media.values())))
    files[ARTICLE] = '{{#invoke:TD2敌人图鉴|render}}\n'.encode()
    rows = retained+list(entries.values())
    require(previous.keys() <= entries.keys(), 'Review retired artwork before proceeding')
    require(len({title_key(e['title'],e['namespace']) for e in rows})==len(rows)
            and len({e['id'].casefold() for e in rows})==len(rows)
            and len({e['source'].casefold() for e in rows})==len(rows), 'Atlas target collision')
    require(not set(media.values()).intersection(asset_reasons(rows,load(root)[1])), 'Held atlas artwork')
    for path,body in files.items():
        target = root/path
        require(target.resolve()==target and (not target.exists() or target.read_bytes()==body),
                'Review existing asset before changing '+path)
    registry['entries']=rows
    files['publishing/registry.json']=(json.dumps(registry,ensure_ascii=False,indent=2)+'\n').encode()
    return files


def main(argv=None):
    cli=argparse.ArgumentParser()
    cli.add_argument('action',choices=['register','check'])
    add_work_argument(cli)
    args=cli.parse_args(argv)
    files=render(ROOT,args.work)
    for name, body in files.items():
        path=ROOT/name
        if path.is_file() and path.read_bytes()==body:
            continue
        require(args.action=='register','Stale atlas target '+name)
        path.parent.mkdir(parents=True,exist_ok=True)
        path.write_bytes(body)
    print('Atlas artwork:',len(files)-2,'registered files')


if __name__=='__main__':
    main()
