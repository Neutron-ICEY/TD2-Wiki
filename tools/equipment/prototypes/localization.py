"""Resolve missing menu strings against native packs and source-bound translations."""
import csv
import re
import struct

from tools.asset_import.text_evidence import metadata_literal_value
from tools.skills.native import GUID


SUPPLEMENTS = 'data/equipment/prototype-translations.json'


def embedded_english(raw):
    # Some item varmaps close with a brace after the last quoted text field.
    match = re.search(r'\btext\s*=\s*(.*?)(?:,\s*type\s*=|\}?$)', raw[1:-1])
    return metadata_literal_value(match[1]) if match else None


def bindings(value):
    if isinstance(value,dict):
        if {'guid','zh','en'} <= value.keys():
            yield value
        else:
            for child in value.values():
                yield from bindings(child)
    elif isinstance(value,(tuple,list)):
        for child in value:
            yield from bindings(child)


def compiled_matches(path, wanted):
    data = path.read_bytes()
    version,count = struct.unpack_from('<II',data)
    if version!=2:
        raise ValueError('Unreviewed localization package version: '+str(path))
    ids = {(int(g[:16],16),int(g[16:],16)):g for g in wanted}
    offset = 8
    for _ in range(count):
        a,b,_revision,size = struct.unpack_from('<QQiH',data,offset)
        offset += 22
        if (a,b) in ids and size:
            yield ids[a,b],data[offset:offset+size].decode('utf8').replace('\r\n','\n')
        offset += size
        # The second string is a separate localized variant, also length-prefixed.
        variant = struct.unpack_from('<H',data,offset)[0]
        offset += 2+variant
    if offset!=len(data):
        raise ValueError('Unexpected localization package length: '+str(path))


def localized_texts(game, supplements, sections):
    bound = {row['guid']:game.bound_texts.get(row['guid'],row) for row in bindings(sections)}
    wanted = set(supplements) | {guid for guid,row in bound.items() if not row['zh']}
    official = {}
    directory = game.raw/'hunter/localization/packages/simplifiedchinese'
    def register(guid,text,pack):
        if guid in official and official[guid][0] != text:
            raise ValueError('Conflicting native Chinese strings for '+guid+' in '+pack)
        official.setdefault(guid,(text,pack))
    for path in sorted(directory.glob('*.locpack')):
        game.paths.add('raw_files/'+path.relative_to(game.raw).as_posix())
        with path.open(encoding='utf-8-sig',newline='') as stream:
            for row in csv.reader(stream):
                if len(row) >= 3 and row[0] in wanted and row[2]:
                    register(row[0],row[2].replace('\r\n','\n'),path.name)
    for path in sorted(directory.glob('*.locpackbin')):
        game.paths.add('raw_files/'+path.relative_to(game.raw).as_posix())
        for guid,text in compiled_matches(path,wanted):
            register(guid,text,path.name)
    return {guid:resolve_text(bound.get(guid), official.get(guid), supplements.get(guid))
            for guid in sorted(wanted)}


def resolve_text(native, official, supplement):
    english = native and (native['en'] or native.get('embeddedEn'))
    row = dict(en=english, enSource=(native or {}).get('enSource'), officialZh=None)
    if not native:
        return dict(row,status='unbound',text=None)
    if official:
        return dict(row,officialZh=official[0],pack=official[1],status='official',text=official[0])
    if supplement and english and english==supplement[0]:
        return dict(row,status='machine',text='[机器翻译]'+supplement[1])
    return dict(row,status='source-changed' if supplement else 'missing',text=None)


def attribute_labels(game,attributes,supplements):
    for uid,definition in attributes.items():
        raw = game.inactive_names.get(uid)
        if raw and definition['roles'] and (match := GUID.search(raw)):
            guid = match[1].upper()
            label = {k:game.native.localization(k).get(guid) for k in ('en','zh')}
            label.update(guid=guid,enabled=False,embeddedEn=embedded_english(raw))
            definition['inactiveName'] = label
            game.bound_texts.setdefault(guid,dict(label,enSource='official' if label['en'] else 'embedded-attribute-name'))
    result = {}
    for uid,(key,translation) in supplements.items():
        definition = attributes.get(uid)
        status = 'unbound' if not definition else 'source-changed'
        if definition and (definition.get('label') or definition.get('inactiveName')):
            status = 'native-binding'
        elif definition and definition['key']==key:
            status = 'machine-label'
        result[uid] = dict(status=status,sourceKey=key,text='[机器翻译]'+translation if status=='machine-label' else None)
    return result


def display_text(db, binding, language='zh'):
    """Same text, language and provenance as the browser's prototypeText accessor."""
    if language not in ('en','zh'):
        raise ValueError('Unsupported language: '+language)
    if isinstance(binding,str):
        uid = binding
        definition = db['attributes'].get(uid,{})
        binding = definition.get('label') or definition.get('inactiveName')
        if not binding:
            label = db['attributeLabels'].get(uid,{})
            if language=='zh' and label.get('text'):
                return dict(text=label['text'],language='zh',status=label['status'])
            return dict(text=definition.get('key'),language=None,status='native-key' if definition else 'missing')
    binding = binding or {}
    extra = db['localization'].get(binding.get('guid'),{})
    en = binding.get('en') or extra.get('en')
    if language=='zh' and binding.get('zh'):
        return dict(text=binding['zh'],language='zh',status='official')
    if language=='zh' and extra.get('text'):
        return dict(text=extra['text'],language='zh',status=extra['status'])
    if en:
        return dict(text=en,language='en',status='english-fallback' if language=='zh' else
                    (binding.get('enSource') or extra.get('enSource') or 'official'))
    return dict(text=None,language=None,status='missing')
