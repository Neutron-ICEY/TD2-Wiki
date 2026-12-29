"""One canonical atlas projection, shared by the offline reader and the Huiji release."""
from base64 import b64encode
from hashlib import sha256
import gzip
import json
from pathlib import Path
import re
import subprocess

from tools.identity import raw_json
from tools.publish.bundle import require
from tools.prototype_topic.__main__ import lua
from . import artwork

SRC = 'tools/enemy_reader'
INPUT = 'data/enemies/reader.json'
LINKS = {'targeting':'mechanic-threat','hub':'hub-mechanics'}


def encode(value):
    return json.dumps(value, ensure_ascii=False, separators=(',',':'), sort_keys=True,allow_nan=False).encode()


def projection(payload,rules):
    data = {k:v for k,v in payload.items() if k!='media'}
    data['index']={k:v for k,v in data['index'].items() if k not in ('links','poster')}
    return dict(schema=1,data=data,icons=rules)


def cover_path(data):
    idx=data['index']
    model=data['d-0'][idx['units'][idx['start']][0]]['model']
    return f'art/{model}/0.webp'


def static_module(root, data):
    idx=data['index']
    uid,name,fac,_,bits,*_=idx['units'][idx['start']]
    item=data['d-0'][uid]
    ranks=item.get('ranks',{})
    metric=ranks.get('精英') or ranks.get(idx['roles'][bits&3]) or next(iter(ranks.values()),None)
    title=(idx['factions'][fac][1].get('name') or '未知')+' · '+(idx['names'][name][0] or '未知')
    hero=dict(title=title,text=re.sub('<[^>]*>','',item.get('official') or ''),
              metric='m-'+str((int(metric[1:])+idx['metricsPerFile']-1)//idx['metricsPerFile']) if metric else '')
    if idx.get('poster'):
        hero.update(poster=idx['poster'],width=artwork.FRAME[0])
    return (root/SRC/'reader.lua').read_text('utf8').replace('TD2_ATLAS_HERO',lua(hero)).encode()


def style(root,rules):
    return '@scope (.td2-atlas) {\n'+(root/SRC/'reader.css').read_text('utf8')+'\n'+rules+'}\n'


def bundle_script(root,release,minify=True):
    template=(root/'wiki/templates/TD2边框角节点.wiki').read_text('utf8')
    frame=template.split('<includeonly>')[-1].split('</includeonly>')[0].strip()
    require(frame.count('td2-corner-node')==4 and '<includeonly>' in template,'Frame contract')
    return subprocess.check_output(['node',str(root/SRC/'build.cjs')],cwd=root,
                                   input=encode(dict(frame=frame,release=release,minify=minify)))

def groups(data):
    """Group by interaction. A frame's key may override the model group for the initial view."""
    first=next(iter(data['d-0'].values()))['model']
    cover=f'art/{first}/0'
    pins='pins-'+first
    yield 'first', {**{k:data[k] for k in ('index','redirects','d-0','m-0')},cover:data[pins][0]}
    yield 'search', {'search':data['search']}
    for prefix, size in [('d-',5),('m-',12)]:
        keys=sorted((k for k in data if k.startswith(prefix) and k!=prefix+'0'),key=lambda k:int(k[2:]))
        for i in range(0,len(keys),size):
            yield prefix+str(i//size+1), {k:data[k] for k in keys[i:i+size]}
    for k,v in sorted(data.items()):
        if k.startswith('pins-'):
            model=k[5:]
            rows={f'art/{model}/{i}':frame for i,frame in enumerate(v)
                  if frame and f'art/{model}/{i}'!=cover}
            if rows:
                yield 'art/'+model,rows


def routes(data,media):
    """Resolve the dependent keys once, before the browser requests a card."""
    idx=data['index']
    cards={uid:card for key,group in data.items() if key.startswith('d-') for uid,card in group.items()}
    size=idx['metricsPerFile']
    result=[]
    covers={}
    for uid,*_ in idx['units']:
        card=cards[uid]
        ranks=card.get('ranks',{})
        model=card.get('model')
        if model:
            path=f'art/{model}/0.webp'
            covers[path]=media[path]
        result.append([model,bool(card.get('pins')),
                       *[(int(ranks[role][1:])+size-1)//size if role in ranks else None for role in idx['roles']]])
    return dict(routes=result,covers=covers,frame=artwork.FRAME)


def assemble(root,entries,config):
    from tools.equipment.admission import Admission
    source=raw_json(root/INPUT)
    require(source['schema']==1,'Unknown atlas projection')
    data=source['data']
    plan=raw_json(root/artwork.SOURCE)
    registered={r['id']:r for r in entries}
    refs=artwork.references(plan)
    media={path:registered[ref]['title'].split(':',1)[1] for path,ref in refs.items()}
    require(set(refs.values())==set(registered['enemy-atlas']['asset_relationships']),'Atlas dependency drift')
    idx=data['index']
    policy = Admission.load(root)
    for uid, *_ in idx['units']:
        policy.check(uid, scope='reader_npcs')
    require(len(idx['units'])==189 and len(data['redirects'])==180 and len(media)==1005,'Atlas scope drift')
    idx['poster']=media[cover_path(data)]
    require((root/artwork.MODULE).read_bytes()==static_module(root,data),'Rebuild atlas module')
    prefix=config['prefix']
    rows=[]
    def resource(role,extension,content,source,images=(),deps=()):
        name=prefix+role+'-'+sha256(content).hexdigest()[:20]+'.'+extension
        title='Gadget:'+name
        rows.append((title,name,content,source,images,deps))
        return title

    release=dict(build=plan['build'],groups={},keys={},**routes(data,media),links={k:registered[v]['title'] for k,v in LINKS.items()})
    delivered=set()
    for id,group in groups(data):
        models={card['model'] for key,values in group.items() if key.startswith('d-')
                for card in values.values() if 'model' in card}
        images={k:v for k,v in media.items() if k.startswith('art/') and k.split('/')[1] in models}
        delivered.update(images)
        raw=encode(dict(schema=1,build=plan['build'],rows=group,images=images))
        body=encode(b64encode(gzip.compress(raw,compresslevel=9,mtime=0)).decode('ascii'))
        title=resource('Data','js',body,INPUT,set(images.values()))
        release['groups'][id]=dict(title=title,sha256=sha256(raw).hexdigest())
        for k in [id] if id.startswith('art/') else group:
            require(k not in release['keys'],'Duplicate atlas key')
            release['keys'][k]=id
    require(delivered=={k for k in media if k.startswith('art/')},'Unreachable art')
    require(len(release['groups'])==76,'Review atlas partition')
    icons=source['icons']
    names=set()
    for name in artwork.SHEETS:
        path='icons/'+name
        require('"'+path+'"' in icons,'Missing icon group '+name)
        names.add(media[path])
        icons=icons.replace('"'+path+'"','"/wiki/Special:FilePath/'+media[path]+'"')
    css=resource('Style','css',style(root,icons).encode(),SRC+'/reader.css',names)
    script=resource('Runtime','js',bundle_script(root,release),SRC+'/online.js',
                    deps=[v['title'] for v in release['groups'].values()])
    return rows,dict(script=script,style=css,first=release['groups']['first']['title'])


def bind(script,entry):
    slot=b'var atlasRelease = null;'
    require(script.count(slot)==1,'Missing atlas entry binding')
    return script.replace(slot,b'var atlasRelease = '+encode(entry)+b';')


def project(root,product,write=False):
    path=product/'audit/reader.json'
    records=raw_json(product/'audit/model-views.json')['models']
    plan=raw_json(root/artwork.SOURCE)
    data=raw_json(path)
    require(data['schema']==1 and len(data['data']['index']['enabled'])==22,'Incomplete atlas')
    for key,m in plan['models'].items():
        actual=records[key]
        require(actual['root']==m['root'] and actual['glb_sha256']==m['glb_sha256'] and actual['frames']==m['frames']
                and sorted({uid for v in records.values() if v['asset']==key for uid in v['uids']})==sorted(m['uids']),
                'Appearance changed '+key)
    targets={INPUT:path.read_bytes(),artwork.MODULE:(product/'overlay'/artwork.MODULE).read_bytes()}
    for name,blob in targets.items():
        dest=root/name
        require(dest.resolve()==dest,'Linked atlas source')
        if not write:
            require(dest.read_bytes()==blob,'Stale projection '+name)
    if write:
        for name,blob in targets.items():
            dest=root/name
            dest.parent.mkdir(parents=True,exist_ok=True)
            dest.write_bytes(blob)


if __name__=='__main__':
    import argparse
    from tools.identity import ROOT
    parser=argparse.ArgumentParser()
    parser.add_argument('product',type=Path,nargs='?')
    checks=parser.add_mutually_exclusive_group()
    checks.add_argument('--check',action='store_true')
    checks.add_argument('--public-check',action='store_true',help='Check assembly without embedded game artwork')
    parser.add_argument('--write',action='store_true')
    args=parser.parse_args()
    if args.check or args.public_check:
        from tools.identity import registry
        require(not args.write and not args.product,'Use a check option alone')
        if args.public_check:
            require(not re.search(r'data\s*:\s*image/',(ROOT/INPUT).read_text('utf8'),re.I),
                    'Embedded artwork in public atlas projection')
        config=raw_json(ROOT/'publishing/reader-editor-production.json')['resource_naming']['enemy_atlas']
        resources,entry=assemble(ROOT,registry(),config)
        require(len(resources)==78 and len({r[0] for r in resources})==78,'Atlas resource count')
        print('Atlas transport checked',entry)
        raise SystemExit
    require(args.product is not None,'Provide a reviewed product')
    from . import workspace
    product=ROOT/args.product
    workspace(product.parent)
    require(product.name!='complete' and product.resolve()==product,'Use an isolated candidate')
    project(ROOT,product,args.write)
