"""The only inputs to ordinary generation are reviewed, sealed snapshots and Registry."""
from hashlib import sha256
import json
from pathlib import Path
import re

from tools.identity import raw_json
from .native import valid_uid

PRIORITY = {'limited': 1, 'project': 2, 'global': 3, 'rotation': 4, 'notice': 5}
SECTIONS = ('seasons', 'rules', 'occurrences')
STATES = {'approved', 'pending', 'excluded'}
SLUG = re.compile('[a-z][a-z0-9-]*')


def fingerprint(value):
    canonical = json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'))
    return sha256(canonical.encode('utf8')).hexdigest()


def rule_id(rule):
    # All bindings, including optional rewards in their original slots, are versioned.
    return rule['definition'] + '-' + fingerprint(rule)[:16]


def status(row, now):
    return 'upcoming' if now < row['start'] else 'active' if now < row['finish'] else 'archived'


def chronological(row):
    return row['start'], row['finish'], row['id']


def priority(row):
    return row['priority'], row['finish'], row['start'], row['id']


def unique(table, key, value):
    if key in table:
        raise ValueError('Duplicate identity: ' + key)
    table[key] = value


def check_period(row):
    if not (type(row['start']) is int and type(row['finish']) is int and 0 < row['start'] < row['finish']):
        raise ValueError('Invalid UTC interval: ' + row['id'])


def admission(root):
    doc = raw_json(Path(root) / 'data/seasons/admission.json')
    if doc['schema_version'] != 1:
        raise ValueError('Unsupported admission schema')
    approvals = {}
    def add(row, role, key, category=None):
        identity = valid_uid(row['uid'])
        if not SLUG.fullmatch(key) or row['status'] not in STATES or not doc['evidence'].get(row['evidence']):
            raise ValueError('Unreviewed season/event: ' + identity)
        if role == 'event' and row['status'] == 'approved' and category not in PRIORITY:
            raise ValueError('Unreviewed activity category: ' + key)
        unique(approvals, identity, dict(row, id=key, role=role, category=category))
    for key, row in doc['seasons'].items():
        add(row, 'season', key)
    for key, row in doc['definitions'].items():
        add(row, 'event', key, row['category'])
    for row in doc['variants']:
        key = row['definition']
        parent = doc['definitions'][key]
        if row['status'] == 'approved' and parent['status'] != 'approved':
            raise ValueError('Approved variant with unapproved definition: ' + key)
        add(row, 'event', key, parent['category'])
    for row in doc['excluded']:
        if row['status'] != 'excluded':
            raise ValueError('Conflicting exclusions')
        add(row, 'excluded', 'excluded')
    return approvals


def check_catalog(facts, approvals):
    """Reject broken relationships even if someone reviewed an incomplete export."""
    periods = sorted(facts['seasons'].values(), key=chronological)
    last = 0
    seen = set()
    for key in ('seasons', 'occurrences'):
        for identity, row in facts[key].items():
            check_period(row)
            if not SLUG.fullmatch(identity) or row['id'] != identity or row['status'] not in STATES:
                raise ValueError('Invalid snapshot identity: ' + identity)
            if row['status'] == 'approved' and not row.get('evidence'):
                raise ValueError('Missing evidence: ' + identity)
    wrappers, schedule_periods = {}, {}
    if not facts.get('audio', {}).keys() <= facts.get('sections', {}).keys() <= facts['seasons'].keys():
        raise ValueError('Season supplement without owner')
    for row in periods:
        item = approvals[valid_uid(row['uid'])]
        unique(wrappers, row['uid'], row)
        unique(schedule_periods, valid_uid(row['period_uid']), row)
        if (item['role'] != 'season' or item['id'] != row['id'] or row['start'] < last
                or not row['name']['zh'] or not row['wrapper']):
            raise ValueError('Invalid season or overlapping calendars: ' + row['id'])
        last = row['finish']
        if row['id'] in facts.get('sections', {}):
            from .details import check_sections
            check_sections(row, facts['sections'][row['id']], facts['audio'].get(row['id']))
    for version, rule in facts['rules'].items():
        item = approvals[valid_uid(rule['uid'])]
        if (version != rule_id(rule) or item['role'] != 'event' or rule['definition'] != item['id']
                or rule['category'] != item['category'] or not rule['name']['zh'] or not rule['kind']['zh']
                or not rule['path'] or rule['status'] not in STATES):
            raise ValueError('Inconsistent rule version: ' + version)
        if 'detail' in rule:
            detail = facts['details'][rule['detail']]
            if detail['uid'] != rule['uid'] or fingerprint(detail) != rule['detail_sha256']:
                raise ValueError('Changed detail snapshot: ' + rule['detail'])
        if rule['category'] == 'global':
            challenges = rule['challenges']
            if (not challenges or len({valid_uid(k) for k in challenges}) != len(challenges)
                    or not rule['rewards']):
                raise ValueError('Invalid global event rules: ' + version)
            for reward in rule['rewards'] + [r for r in rule['alternate_rewards'] if r is not None]:
                valid_uid(reward)
    for row in facts['occurrences'].values():
        rule = facts['rules'].get(row['rule'])
        if not rule or row['uid'] != rule['uid'] or row['definition'] != rule['definition']:
            raise ValueError('Broken rule reference: ' + row['id'])
        binding = valid_uid(row['entry_uid']), row.get('period_key')
        if binding in seen:
            raise ValueError('Reused occurrence reference: ' + row['id'])
        seen.add(binding)
        if not row['seasons'] or len(set(row['seasons'])) != len(row['seasons']):
            raise ValueError('Missing or duplicate season association')
        for season in row['seasons']:
            period = facts['seasons'][season]
            if period['start'] >= row['finish'] or row['start'] >= period['finish']:
                raise ValueError('Occurrence outside linked season: ' + row['id'])


def load(root):
    base = Path(root) / 'data'
    index = raw_json(base / 'seasons/index.json')
    if index['schema_version'] != 1 or not index['batches']:
        raise ValueError('Unrecognized season snapshot provenance')
    used = set()

    def sealed(path):
        if not re.fullmatch(r'(seasons|events)/[a-z][a-z0-9-]*\.json', path) or path in used:
            raise ValueError('Invalid or repeated snapshot path: ' + path)
        used.add(path)
        file = base / path
        if (file.is_symlink() or not file.resolve().is_relative_to(base.resolve())
                or not file.is_file() or sha256(file.read_bytes()).hexdigest() != index['files'].get(path)):
            raise ValueError('Snapshot SHA-256 mismatch: ' + path)
        return raw_json(file)

    # Adding a season or a return never requires rewriting an earlier snapshot file.
    result = {key: {} for key in (*SECTIONS, 'details', 'sections', 'audio', 'supplements')}
    for batch in index['batches']:
        if not batch['source_id'] or not any(batch.get(k) for k in SECTIONS):
            raise ValueError('Missing batch identity or facts')
        for key in SECTIONS:
            if key in batch:
                for identity, row in sealed(batch[key]).items():
                    unique(result[key], identity, row)
        for key, path in batch.get('supplements', {}).items():
            unique(result['supplements'], key, sealed(path))
        for path in batch.get('details', []):
            if not path.startswith('events/'):
                raise ValueError('Invalid detail snapshot')
            unique(result['details'], Path(path).stem, sealed(path))
        for section in ('sections', 'audio'):
            for key, path in batch.get(section, {}).items():
                if not path.startswith('seasons/'):
                    raise ValueError('Invalid supplemental snapshot')
                unique(result[section], key, sealed(path))
    details = {r['detail'] for r in result['rules'].values() if 'detail' in r}
    if set(index['files']) != used or details != result['details'].keys():
        raise ValueError('Unaccounted snapshot files')
    approvals = admission(root)
    check_catalog(result, approvals)
    return result


def approved(facts, approvals):
    """Only an approved opening of an approved version within an admitted season is visible."""
    seasons = {k: r for k, r in facts['seasons'].items()
               if r['status'] == approvals[r['uid']]['status'] == 'approved'}
    rules = {k: r for k, r in facts['rules'].items()
             if r['status'] == approvals[r['uid']]['status'] == 'approved'}
    openings = [r for r in facts['occurrences'].values() if r['status'] == 'approved'
                and r['rule'] in rules and all(s in seasons for s in r['seasons'])]
    return sorted(seasons.values(), key=chronological), rules, sorted(openings, key=chronological)
