"""Reduce native review output to the stable references used for future comparisons."""
from collections import defaultdict
import json
import re

from .projection import unique


def read(path):
    return json.loads(path.read_text('utf8'))


def card_chains(raw, records):
    """Confirm exact collectible, include-tag and loot table references up to a placed deck NPC."""
    placements = defaultdict(list)
    for path in sorted((raw / 'hunter/sequence').glob('*deckof*.msequence.decompiled')):
        for line, text in enumerate(path.read_text('utf-8-sig').splitlines(), 1):
            for npc in re.findall(r'"([^"]+\.mnpc)"', text.lower()):
                placements[npc].append(f'{path.relative_to(raw).as_posix()}:{line}')
    for uid, row in records.items():
        if not row['group'].startswith('Database_Cards'):
            continue
        for chain in row['paths']:
            if len(chain) != 4 or chain[-1] not in placements:
                continue
            item, table, npc = [(raw / file).read_text('utf-8-sig') for file in chain[1:]]
            if not re.search(r'^\s*myCollectible .*?= .*? ' + uid + r'\s*$', item, re.M | re.I):
                continue
            include = re.findall(r'myIncludeLootTags\s*\{([^}]+)\}', table)
            tags = set(re.findall(r'\bDeck(?:52|22)_\d+\b', ' '.join(include), re.I))
            tags &= set(re.findall(r'\bDeck(?:52|22)_\d+\b', item, re.I))
            table_id = re.search(r'^LootTable .*?uid=(\w{32})', table, re.M)
            actor_id = re.search(r'^NPC .*?uid=(\w{32})', npc, re.M)
            item_id = re.search(r'^CollectibleItem .*?uid=(\w{32})', item, re.M)
            if len(tags) != 1 or not (table_id and actor_id and item_id):
                continue
            if not re.search(r'^\s*myLootTable .*?= .*? ' + table_id[1] + r'\s*$', npc, re.M | re.I):
                continue
            yield uid, dict(item=item_id[1], tag=tags.pop(), table=table_id[1], npc=actor_id[1],
                            files=chain[1:], sequences=placements[chain[-1]])


def echo_chains(raw, records):
    """Join the script's Reward value to an explicit RewardCollectible in its group."""
    groups = defaultdict(list)
    for path in sorted((raw / 'hunter/game system data/juice/rewards').glob('rwg_echo_*.mreward')):
        text = path.read_text('utf-8-sig')
        group = re.search(r'^RewardGroup .*?uid=(\w{32})', text, re.M)
        if group and 'RewardCollectible ' in text:
            for uid in re.findall(r'^\s*myCollectible .*?= .*? (\w{32})\s*$', text, re.M):
                groups[uid.upper()].append((group[1].upper(), path.relative_to(raw).as_posix()))
    for uid, row in records.items():
        for group, file in groups.get(uid, []):
            for script in row['scripts']:
                path = raw / 'hunter/scripts' / (script + '.decompiled')
                text = path.read_text('utf-8-sig')
                ref = re.search(r'#&?' + group + r',?\s*},\s*valueType = "RShared:Reward"', text, re.I)
                if ref:
                    line = text.count('\n', 0, ref.start()) + 1
                    yield uid, dict(reward=group, file=file, script=f'{path.relative_to(raw).as_posix()}:{line}')


def collect(output, raw):
    """Always recompute from this export. The Wiki consumes only approved, indexed facts."""
    records = read(output / 'evidence.json')
    native = read(output / 'data/progress/collectible-sources.json')['sources']
    inherited = read(output / 'review.json')['inherited']
    proofs = {}
    for uid, record in records.items():
        source = native.get(uid, {})
        proof = dict(file=record['file'], subset=record['subset'])
        if uid in inherited:
            proof['inherited'] = inherited[uid]
        if source:
            proof['kind'] = source['kind']
            for key in ('evidence', 'mission_uid', 'points'):
                if source.get(key):
                    proof[key] = source[key]
        proofs[uid] = proof
    for kind, chains in [('cards', card_chains), ('echoes', echo_chains)]:
        for uid, evidence in chains(raw, records):
            proofs[uid].setdefault(kind, []).append(evidence)
    places = unique(read(output / 'data/map/places.json')['places'])
    return {'progress/provenance': proofs, 'map/evidence': {key: row['evidence'] for key, row in places.items()}}


def write(output, raw):
    for name, facts in collect(output, raw).items():
        path = output / 'data' / (name + '.json')
        path.write_bytes((json.dumps(facts, ensure_ascii=False, indent=2) + '\n').encode())
