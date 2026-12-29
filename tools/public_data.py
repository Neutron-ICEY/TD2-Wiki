"""Keep publishing metadata out of shared JSON without changing the build contract."""
import html
import re
from urllib.parse import unquote

from tools.publish.bundle import json_bytes, read_json


BASELINE = 'publishing/baseline.json'
REGISTRY = 'publishing/registry.json'
PROJECTIONS = {BASELINE, REGISTRY}
WITHHELD = '已隐去'
BASELINE_FIELDS = {
    'id', 'title', 'namespace', 'page_id', 'revision_id', 'revision_sha1',
    'content_hash', 'candidate_sha256', 'file_revision', 'file_sha1', 'published_at', 'observed_at',
    'retired', 'status', 'reviewed_by', 'exists',
}
REGISTRY_FIELDS = {
    'id', 'kind', 'source', 'title', 'namespace', 'related_entity', 'ownership',
    'generator', 'change_reason', 'content_model', 'content_sha256', 'search_targets',
    'asset_relationships', 'asset_relationship_source', 'assets', 'naming', 'items',
    'native_event', 'native_image_source', 'native_modifier', 'native_pass',
    'native_recording', 'native_season', 'native_sprite', 'native_sprites',
    'image_source_kind', 'lifecycle',
}


def project(name, source):
    """Select public fields. Never turn missing review information into a valid entry."""
    if name.casefold() not in PROJECTIONS:
        raise ValueError('No public projection for ' + name)
    baseline = name.casefold() == BASELINE
    fields = BASELINE_FIELDS if baseline else REGISTRY_FIELDS
    marker = 'reviewed_by' if baseline else 'change_reason'
    header = {'schema_version', 'target'} if baseline else {'schema_version', 'target', 'mode', 'namespace_prefixes'}
    if not isinstance(source, dict) or not isinstance(source.get('entries'), list):
        raise ValueError('Invalid publishing data: ' + name)
    public = {key: value for key, value in source.items() if key in header}
    public['entries'] = []
    for row in source['entries']:
        if not isinstance(row, dict) or not isinstance(row.get(marker), str) or not row[marker].strip():
            raise ValueError(f'Missing {marker} in {name}')
        if baseline and any(isinstance(row.get(key), (list, dict)) for key in fields):
            raise ValueError('Invalid nested baseline value: ' + name)
        # Immutable resources are named from the pre-save bytes. MediaWiki may trim those bytes.
        if baseline and 'candidate_sha256' in row and (
                not isinstance(row['candidate_sha256'], str) or
                not re.fullmatch('[0-9a-f]{64}', row['candidate_sha256'])):
            raise ValueError('Invalid candidate file digest: ' + name)
        if baseline and row.get('published_at', '') is None:
            raise ValueError('Cannot distribute an entry requiring private receipt validation: ' + name)
        public['entries'].append({key: WITHHELD if key == marker else value
                                  for key, value in row.items() if key in fields})
    return public


def export_bytes(name, source):
    return json_bytes(project(name, read_json(source)))


# Apply to parsed keys and strings, including nested arrays and escaped JSON text.
PRIVATE_FIELDS = {
    'reviewedby', 'reviewer', 'aireview', 'aireviewer', 'reviewrecord', 'reviewlog', 'audittrail',
    'reviewnote', 'reviewnotes', 'internalreview', 'internalreviewer',
    'receipt', 'previousreceipt', 'revisionreceipt', 'publicationrecord', 'activationreviewrecord',
    'approval', 'approvedby', 'approvallog', 'authorization', 'authorizedby', 'userapproval',
    'userauthorization', 'authorizationrecord', 'authorizationlog', 'approvalrecord',
    'basecommit', 'privatebaseline', 'privatefields', 'privatenotes', 'internalnotes',
    'candidate', 'candidateid', 'candidatenumber', 'candidateno', 'internalcandidate', 'internalcandidateid',
    'clipboard', 'clipboardid', '授权', '审批', '内部候选', '内部候选号', '候选号', '审核人', '审核者', '回执',
}
PROCESS = (r'codex|chatgpt|claude|(?:内部候选号?|私有基线|完整工程提交)\s*[:：\x60# ]*\s*[a-f0-9]{3,}|'
           r'(?:候选号?|candidate|sandbox)[\s#:_：-]*\d{3,}|(?<!\d)\d{3,}\s*号?\s*候选|'
           r'(?:用户|维护者)(?:已|明确|最终)?(?:授权|批准|审核)|已批准\s*[a-z]\d|'
           r'用户确认填写|本地候选[，、。]|审批记录|授权(?:记录|过程)|审核人\s*[:：]|'
           r'\b(?:user|maintainer)[ _-]+(?:approval|approved|authori[sz](?:ation|ed)|reply)\b|approval\.md|'
           r'clipboard[-_]|剪贴板导出|git:[a-f0-9]{7,40}:')
PRIVATE_TEXT = re.compile(PROCESS + r'|publishing/history/|docs/(?:audit|research)/|\.codex-tasks/|'
                          r'(?<![a-z0-9])[a-z]:/|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}', re.I | re.ASCII)


def private_value(item, *, baseline=False):
    if isinstance(item, dict):
        for key, value in item.items():
            if baseline and key == 'reviewed_by' and value == WITHHELD:
                continue
            if (key.lower().replace('_', '').replace('-', '') in PRIVATE_FIELDS
                    or private_value(key) or private_value(value, baseline=baseline)):
                return True
    elif isinstance(item, list):
        return any(private_value(value, baseline=baseline) for value in item)
    elif isinstance(item, str):
        if '&' in item or '%' in item:
            item = unquote(html.unescape(item))
        return bool(PRIVATE_TEXT.search(item.replace('\\', '/')))
    return False


def validate(name, path, *, from_full=False):
    try:
        data = read_json(path)
    except ValueError:
        raise ValueError('Invalid public JSON: ' + name) from None
    if name.casefold() in PROJECTIONS:
        projected = project(name, data)
        if not from_full and data != projected:
            raise ValueError('Unfiltered publishing data: ' + name)
        data = projected
    if private_value(data, baseline=name.casefold() == BASELINE):
        raise ValueError('Private field or value in public JSON: ' + name)
