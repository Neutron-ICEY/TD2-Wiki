"""Resolve the native signed Sprite ID and keep Wiki asset addresses registry-owned."""
import hashlib
import io
import re
from pathlib import PurePosixPath
from PIL import Image
from tools.brand_sets.equipment import asset_image_name


def sprite_id(name):
    value = 0
    for byte in name.encode('ascii'):
        value = ((value ^ byte) * 214013 + 2531011) & 0xffffffff
    return value - (1 << 32) if value >= 1 << 31 else value


def mask(image):
    if image.mode == 'L':
        alpha = image
    else:
        rgba = image.convert('RGBA')
        _, green, blue, opacity = rgba.getextrema()
        if (green, blue, opacity) != ((0,0),(0,0),(255,255)):
            return None
        alpha = rgba.getchannel('R')
    out = Image.new('RGBA',image.size,'white')
    out.putalpha(alpha)
    return out


def png(image):
    stream = io.BytesIO()
    image.save(stream,'PNG')
    return stream.getvalue()


class Media:
    def __init__(self, root):
        self.current = root/'resources/game/current'
        self.entries = {}
        self.payloads = {}
        self.atlases = {}

    def atlas(self, path, wanted=(), preferred=None):
        preferred = preferred or {}
        key = path, tuple(sorted(wanted)), tuple(sorted(preferred.items()))
        if key not in self.atlases:
            text = (self.current/'raw_files'/(path+'.decompiled')).read_text('utf8')
            texture = 'images/'+str(PurePosixPath(re.search(r'myTexture = "([^"]+)"',text)[1].lower()).with_suffix('.png'))
            data = (self.current/texture).read_bytes()
            image = Image.open(io.BytesIO(data))
            glyphs = {}
            dimensions = tuple(int(re.search('myTexture'+key+r' = (\d+)',text)[1]) for key in ('Width','Height'))
            if image.size != dimensions:
                raise ValueError('Atlas texture dimensions changed ' + path)
            cells = re.findall(r'\{([^{}]*\bmyName = "[^"]+"[^{}]*)\}',text)
            if len(cells) != int(re.search(r'mySpriteCount = (\d+)',text)[1]):
                raise ValueError('Incomplete native atlas ' + path)
            for cell in cells:
                name = re.search(r'myName = "([^"]+)"',cell)[1]
                uid = sprite_id(name)
                # Some older atlas cells retain mixed case in the export. A
                # targeted lookup accepts only matches to the declared native ID.
                ids = {uid, sprite_id(name.lower())}.intersection(wanted) if wanted else {uid}
                if not ids:
                    continue
                x,y,w,h = [float(re.search(r'my'+key+r' = ([^,\s}]+)',cell)[1]) for key in 'XYWH']
                rect = tuple(round(v*n) for v,n in zip((x,y,x+w,y+h),dimensions*2))
                if not (0 <= rect[0] < rect[2] <= image.width and 0 <= rect[1] < rect[3] <= image.height):
                    raise ValueError('Invalid native atlas bounds for ' + name)
                for uid in ids:
                    if uid in preferred and rect != preferred[uid]:
                        continue
                    if uid in glyphs:
                        raise ValueError('Ambiguous sprite ID ' + name)
                    glyphs[uid] = (name, rect)
            self.atlases[key] = image, texture, glyphs
        return self.atlases[key]

    def add(self, kind, key, label, owner, provenance, content):
        digest = hashlib.sha256(content).hexdigest()
        if key in self.entries:
            if self.entries[key]['sha256'] != digest or self.entries[key]['source'] != provenance['source']:
                raise ValueError('Conflicting asset identity ' + key)
            return key
        purpose = 'Background' if kind == 'Banner' else 'Icon'
        category = 'UI' if kind=='Currency' else 'Skill'
        self.entries[key] = dict(**provenance, category=category, subtype=kind, english_label=label,
                                candidate=asset_image_name(category,label,purpose,subtype=kind,owner=owner), sha256=digest)
        self.payloads[key] = content
        return key

    def symbol(self, binding, label, owner='', kind='Symbol', color=None):
        sheet = binding['sheet']
        image, texture, cells = self.atlas(sheet)
        name, rect = cells[binding['id']]
        key = ('ui-' if kind=='Currency' else 'skill-')+kind.lower()+'-'+name.replace('_','-')
        extracted = mask(image.crop(rect))
        if extracted is None or not extracted.getchannel('A').getbbox():
            raise ValueError('Unreviewed symbol channels ' + name)
        meta = dict(source=texture, sheet='raw_files/'+sheet+'.decompiled', sprite_id=binding['id'],
                    sprite_name=name, bounds=list(rect), conversion='mask')
        if color:
            alpha,red,green,blue = bytes.fromhex(color.removeprefix('0x'))
            tinted = Image.new('RGBA',extracted.size,(red,green,blue,alpha))
            tinted.putalpha(extracted.getchannel('A').point(lambda x: round(x*alpha/255)))
            extracted = tinted
            meta.update(conversion='tinted-mask',color=color)
        return self.add(kind,key,label,owner,meta,png(extracted))

    def loose(self, path, kind, label, owner=''):
        if not path:
            raise ValueError('Missing '+kind+' texture for '+label)
        stem = PurePosixPath(path).stem
        key = 'skill-'+kind.lower()+'-'+re.sub('[^a-z0-9]+','-',stem.lower()).strip('-')
        if key in self.entries and self.entries[key]['source']==path:
            return key
        content = (self.current/path).read_bytes()
        # Loose inventories and skin logos are finished artwork. Only atlas glyphs use a mask.
        with Image.open(io.BytesIO(content)) as image:
            image.load()
        return self.add(kind,key,label,owner,dict(source=path,conversion='original'),content)

    def bind(self, families):
        for f in families.values():
            owner = f['name']['en'].strip()
            f['banner_ref'] = self.loose(f['banner'],'Banner',owner)
            f['symbol_ref'] = self.symbol(f['sprite'],owner)
            for v in f['variants']:
                label = v['name']['en'].strip()
                v['symbol_ref'] = self.symbol(v['sprite'],label,owner)
                v['art_ref'] = self.loose(v['art'],'Render',label,owner)
                spec = v.get('specialization')
                if spec:
                    spec['asset_ref'] = self.symbol(spec['sprite'],spec['name']['en'],kind='Specialization')
                cost = v['cost']
                if cost and cost['amount']:
                    cost['asset_ref'] = self.symbol(cost['sprite'],cost['name']['en'],kind='Currency',color=cost['color'])
            for skin in f['skins']:
                # Several store variants have the same localized name in the same family.
                label = PurePosixPath(skin['art']).stem.replace('_',' ')
                skin['asset_ref'] = self.loose(skin['art'],'Skin',label,owner)
            for slot in f['sockets']:
                for item in slot['mods']:
                    spec = item['specialization']
                    if spec:
                        spec['asset_ref'] = self.symbol(spec['sprite'],spec['name']['en'],kind='Specialization')
