"""Check documentation and JSON in a proposed public checkout."""
import argparse
import html
from html.parser import HTMLParser
import json
from pathlib import Path, PurePosixPath
import posixpath
import re
import subprocess
import sys
from urllib.parse import unquote, urlsplit

from tools import public_data
from tools.github_sync import check_name, fields, git, names_input, regular, restricted_paths, shared_names
from tools.publish import distribution


RENDERER = Path(__file__).with_name('doc_markup') / 'render.cjs'
RULES = {
    'private path': r'\.codex-tasks(?:/|\b)|publishing/history(?:/|\b)|docs/(?:research|audit)(?:/|\b)|compat/d2bt\b|(?:\.\./)+workspace/|启动功能工作台\.cmd|(?<![a-z0-9])[a-z]:/',
    'agent or private baseline': (public_data.PROCESS + r'|(?<![\w/])(?=[a-f0-9]{0,6}[a-f])'
                                 r'(?=[a-f0-9]{0,6}\d)[a-f0-9]{7}(?![\w/])'),
    'personal procedure': (r'无需(?:再|另行)?(?:询问|调查选装来源)|(?:回执|验收)[^。\n]{0,60}'
                           r'(?:禁填|不填|不标注|不设(?:置)?字段|均不记录|不为排除项|排除普通入口|不使用独立未登录会话)|'
                           r'(?:禁止|不得)在回执|任务授权按当前会话|各自(?:获得明确|独立)授权|'
                           r'td2sync\.full|refs/td2-sync/base|tools\.github_sync\s+(?:checkpoint|import|export)'),
}
POLICY = {name: re.compile(pattern, re.I) for name, pattern in RULES.items()}


class Links(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.urls = []
        self.anchors = set()
        self.heading_ids = set()
        self.heading = None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        for key in ('href', 'src', 'poster'):
            if value := attrs.get(key):
                self.urls.append(value)
        if value := attrs.get('srcset'):
            self.urls.extend(entry.split()[0] for entry in value.split(',') if entry.strip())
        for key in ('id', 'name'):
            if attrs.get(key):
                self.anchors.add(attrs[key])
        if re.fullmatch(r'h[1-6]', tag):
            self.heading = []

    def handle_data(self, data):
        if self.heading is not None:
            self.heading.append(data)

    def handle_endtag(self, tag):
        if self.heading is not None and re.fullmatch(r'h[1-6]', tag):
            slug = re.sub(r'[^\w -]', '', ''.join(self.heading).lower()).replace(' ', '-')
            unique = slug
            suffix = 0
            while unique in self.heading_ids:
                suffix += 1
                unique = f'{slug}-{suffix}'
            self.heading_ids.add(unique)
            self.anchors.add(unique)
            self.heading = None


def is_document(name):
    path = PurePosixPath(name.lower())
    if path.suffix in {'.md', '.wiki', '.wikitext', '.html', '.htm'}:
        return True
    return (path.suffix in {'.txt', '.rst', '.yml', '.yaml', '.tmpl', '.j2'} and
            any(word in name.lower() for word in ('template', 'guide', 'acceptance', '模板', '指南', '验收')))


def checked_source(name):
    return is_document(name) or name.lower().endswith('.json')


def public_tree(repo, overrides, private):
    """Only indexed targets and actual transfer entries can satisfy a repository link."""
    indexed = fields(git(repo, 'ls-files', '--cached', '-z'))
    names = sorted(set(indexed) | overrides.keys())
    ignored = fields(git(repo, 'check-ignore', '--no-index', '-z', '--stdin',
                         data=names_input(names), allowed=(0, 1)))
    excluded = set(ignored) | restricted_paths(names, private)
    tree = {}
    for name in names:
        check_name(name)
        root = overrides.get(name, repo)
        if name in excluded:
            if checked_source(name) and regular(root, name):
                raise ValueError(f'Document outside public policy: {name}')
            continue
        if regular(root, name):
            tree[name] = root / name
    return tree


def inspect(tree, extra_docs=None, *, from_full=()):
    sources_by_name = tree | (extra_docs or {})
    documents = {name: path.read_text('utf-8-sig') for name, path in sources_by_name.items() if is_document(name)}
    sources = []
    owners = []
    violations = []
    for name, path in sources_by_name.items():
        if name.lower().endswith('.json'):
            try:
                public_data.validate(name, path, from_full=name in from_full)
            except ValueError as error:
                violations.append(str(error))
    parsers = {name: Links() for name in documents}
    for name, source in documents.items():
        for i, line in enumerate(source.splitlines(), 1):
            normalized = unquote(html.unescape(line)).replace('\\', '/')
            for label, pattern in POLICY.items():
                if hit := pattern.search(normalized):
                    violations.append(f'{name}:{i}: {label}: {hit[0]}')
        # Comments are hidden by the Markdown renderer. Validate their markup independently.
        path = PurePosixPath(name.lower())
        # Frontend HTML loads generated assets at runtime. Its comments are documentation.
        if (path.suffix not in {'.htm', '.html'} or 'docs' in path.parts
                or any(word in name.lower() for word in ('guide', '指南', '验收'))):
            sources.append(source)
            owners.append((name, True))
        else:
            page = Links()
            page.feed(source)
            parsers[name].anchors.update(page.anchors)
        comments = re.findall(r'<!--(.*?)-->', source, re.S)
        comments.extend(re.findall(r'<noinclude\b[^>]*>(.*?)</noinclude>', source, re.I | re.S))
        for part in comments:
            sources.append(part)
            owners.append((name, False))
    if sources:
        result = subprocess.run(['node', str(RENDERER)], input=json.dumps(sources).encode(),
                                capture_output=True)
        if result.returncode:
            raise ValueError('Markdown parser failed (npm ci --prefix tools/doc_markup): ' +
                             result.stderr.decode('utf8', 'replace').strip())
        for (name, visible), rendered in zip(owners, json.loads(result.stdout), strict=True):
            page = Links()
            page.feed(rendered)
            parsers[name].urls.extend(page.urls)
            if visible:
                parsers[name].anchors.update(page.anchors)
    directories = {str(p) for name in tree for p in PurePosixPath(name).parents}
    broken = []
    for name, parser in parsers.items():
        for href in parser.urls:
            url = urlsplit(href)
            if url.scheme or url.netloc:
                continue
            path = unquote(url.path).replace('\\', '/')
            target = name
            if path:
                target = posixpath.normpath(path.lstrip('/') if path.startswith('/') else
                                            posixpath.join(posixpath.dirname(name), path))
            anchor = unquote(url.fragment)
            if target not in tree and target not in directories:
                broken.append(f'{name}: missing target: {href}')
            elif anchor:
                anchor_page = target
                if target in directories:
                    anchor_page = posixpath.normpath(posixpath.join(target, 'README.md'))
                if target in tree and re.fullmatch(r'L\d+(?:-L\d+)?', anchor):
                    first, *last = map(int, re.findall(r'\d+', anchor))
                    if target in from_full and target.casefold() in public_data.PROJECTIONS:
                        length = len(public_data.export_bytes(target, tree[target]).splitlines())
                    else:
                        length = len(tree[target].read_bytes().splitlines())
                    end = last[0] if last else first
                    if not 1 <= first <= end <= length:
                        broken.append(f'{name}: missing lines: {href}')
                elif anchor_page not in parsers or anchor not in parsers[anchor_page].anchors:
                    broken.append(f'{name}: missing anchor: {href}')
    return len(documents), broken, violations


def check(repo, overrides, private):
    tree = public_tree(repo, overrides, private)
    # A previous partial export can leave untracked sources. Check them without
    # treating unrelated untracked files as committed link targets.
    others = fields(git(repo, 'ls-files', '--others', '--exclude-standard', '-z'))
    extra = {name: repo / name for name in others
             if name not in overrides and checked_source(name) and regular(repo, check_name(name))}
    count, broken, violations = inspect(tree, extra, from_full={name for name, root in overrides.items() if root != repo})
    json_count = sum(name.lower().endswith('.json') for name in tree.keys() | extra.keys())
    summary = f'{count} public documents; {json_count} JSON files; dead links: {len(broken)}; policy hits: {len(violations)}'
    if broken or violations:
        raise ValueError('\n'.join([*broken, *violations, summary]))
    print(summary)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--repo', type=Path, default=Path.cwd(), help='Collaboration checkout')
    parser.add_argument('--shared-from', type=Path, help='Preview existing public paths with shared sources from this checkout')
    parser.add_argument('paths', nargs='*', help='Exact reviewed candidate paths; default: all indexed shared paths')
    args = parser.parse_args()
    repo = args.repo.resolve()
    full = (args.shared_from or repo).resolve()
    if not git(repo, 'check-attr', 'td2-manual', '--', '.gitignore').rstrip().endswith(b': set'):
        raise ValueError('Supply the collaboration checkout with --repo.')
    _, _, private = distribution.load(full)
    names = args.paths or (fields(git(repo, 'ls-files', '--cached', '-z')) if args.shared_from else [])
    overlays = shared_names(repo, sorted(names), args.paths, private) if names else []
    check(repo, dict.fromkeys(overlays, full), private)


if __name__ == '__main__':
    try:
        main()
    except (ValueError, OSError) as error:
        sys.exit(str(error))
