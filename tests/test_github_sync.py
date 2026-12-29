import contextlib
import hashlib
import io
import json
import tempfile
import unittest
from pathlib import Path, PurePosixPath
from unittest.mock import patch

from tools import public_data
from tools.github_sync import BASE_REF, git, main, restricted_paths, sync
from tools.public_docs import public_tree
from tools.publish.bundle import load_state


class RestrictedPathsTests(unittest.TestCase):
    def test_casefolded_boundaries_match_self_and_descendants_only(self):
        boundaries = ['Data/Straße', 'data/STRASSE', 'assets/徽标.png']
        blocked = {'DATA/STRASSE', 'data/Straße', 'data/strasse/a/b.txt', 'Assets/徽标.PNG'}
        allowed = {'data', 'data/Strasse2/a', 'other/data/strasse', 'assets/徽标.png.bak'}
        self.assertEqual(restricted_paths(iter(blocked | allowed), map(PurePosixPath, boundaries)), blocked)

    def test_matches_pathlib_for_empty_nested_and_overlapping_boundaries(self):
        names = ['a', 'a/b', 'A/B/c', 'a/bb', 'b/a', 'b', 'a//./b/c', '/a/b', 'a/b']
        for roots in [(), ('a/b',), ('A', 'a/b', 'b/a'), ('.',), ('/',)]:
            with self.subTest(roots=roots):
                boundaries = [PurePosixPath(root) for root in roots]
                expected = {name for name in names if any(
                    PurePosixPath(name.casefold()).is_relative_to(root.as_posix().casefold())
                    for root in boundaries)}
                self.assertEqual(restricted_paths(names, boundaries), expected)


class CheckoutSyncTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.repo, self.full = (Path(tmp.name).resolve() / name for name in ('collaboration', 'full'))
        for root in (self.repo, self.full):
            root.mkdir()
            git(root, 'init', '-q')
            git(root, 'config', 'user.name', 'Test')
            git(root, 'config', 'user.email', 'test@example.invalid')
            (root / '.gitattributes').write_text('*.txt text eol=lf\n/.gitattributes td2-manual\n/.gitignore td2-manual\n')
            (root / '.gitignore').write_text('private/\n')
            (root / 'article.txt').write_bytes(b'first\n' if root == self.repo else b'first\r\n')
            (root / 'image.bin').write_bytes(b'\0\r\n')
            git(root, 'add', '.')
            git(root, 'commit', '-qm', 'initial')
        publishing = self.full / 'publishing'
        publishing.mkdir()
        (publishing / 'registry.json').write_text(json.dumps({'entries': []}), encoding='utf8')
        (publishing / 'distribution-holds.json').write_text(json.dumps(
            {'schema_version': 1, 'asset_holds': [], 'local_only_paths': []}), encoding='utf8')
        self.run_sync('checkpoint')

    def run_sync(self, action, *paths, discover=False):
        with contextlib.redirect_stdout(io.StringIO()) as output:
            sync(self.repo, self.full, action, list(paths), discover=discover)
        return output.getvalue()

    def test_discovery_is_read_only_and_survives_a_real_checkpoint_advance(self):
        for name in ('approved.py', 'later.py', 'draft.py'):
            (self.full / name).write_text('pass\n')
        git(self.full, 'add', 'later.py', 'approved.py')
        start = git(self.repo, 'rev-parse', BASE_REF)
        argv = ['github_sync', 'status', '--discover', '--repo', str(self.repo), '--full', str(self.full)]
        with patch('sys.argv', argv), contextlib.redirect_stdout(io.StringIO()) as out:
            main()
        self.assertIn('0 differed.', out.getvalue())
        self.assertEqual([s for s in out.getvalue().splitlines() if s.startswith('review-new ')],
                         ['review-new approved.py', 'review-new later.py'])
        self.assertNotIn('draft.py', out.getvalue())
        self.assertEqual(git(self.repo, 'rev-parse', BASE_REF), start)
        self.assertEqual(git(self.repo, 'status', '--porcelain'), b'')
        self.run_sync('export')
        self.assertFalse((self.repo / 'approved.py').exists())
        self.assertFalse((self.repo / 'later.py').exists())
        self.assertIn('export approved.py', self.run_sync('export', 'approved.py'))
        self.assertEqual((self.repo / 'approved.py').read_bytes(), (self.full / 'approved.py').read_bytes())
        git(self.repo, 'add', 'approved.py')
        git(self.repo, 'commit', '-qm', 'reviewed addition')
        self.run_sync('checkpoint')
        self.assertNotEqual(git(self.repo, 'rev-parse', BASE_REF), start)
        report = self.run_sync('status', discover=True)
        self.assertIn('0 differed.', report)
        self.assertIn('review-new later.py', report)
        self.assertNotIn('approved.py', report)
        self.assertFalse((self.repo / 'later.py').exists())

    def test_discovery_filters_paths_assets_digests_and_missing_files(self):
        (self.repo / '.gitattributes').write_text((self.repo / '.gitattributes').read_text() +
                                                   '/manual.py td2-manual\n')
        (self.repo / '.gitignore').write_text('private/\nignored.py\n')
        names = ['ignored.py', 'manual.py', 'Internal/notes.py', 'art.bin', 'renamed.py', 'gone.py', 'useful.py']
        for name in names:
            path = self.full / name
            path.parent.mkdir(exist_ok=True)
            path.write_text(name)
        git(self.full, 'add', *names)
        (self.full / 'gone.py').unlink()
        digest = hashlib.sha256(b'renamed.py').hexdigest()
        publishing = self.full / 'publishing'
        (publishing / 'distribution-holds.json').write_text(json.dumps({
            'schema_version': 1, 'local_only_paths': ['internal'],
            'asset_holds': [{'reason': 'test', 'assets': {'held': digest}}]}))
        (publishing / 'registry.json').write_text(json.dumps(
            {'entries': [{'kind': 'assets', 'source': 'ART.bin'}]}))
        report = self.run_sync('status', discover=True)
        self.assertIn('review-new useful.py', report)
        for name in names[:-1]:
            self.assertNotIn(name, report)
        self.assertIn('distribution-hold renamed.py', self.run_sync('status', 'renamed.py'))

    def test_discovery_never_reclassifies_existing_changes_or_deletions(self):
        self.assertIn('0 new candidates', self.run_sync('status', discover=True))
        git(self.repo, 'rm', 'article.txt')
        (self.repo / 'image.bin').write_bytes(b'outside')
        (self.full / 'image.bin').write_bytes(b'inside')
        report = self.run_sync('status', discover=True)
        self.assertIn('review-deletion article.txt', report)
        self.assertIn('conflict image.bin', report)
        self.assertIn('0 new candidates', report)
        self.assertNotIn('review-new ', report)

    def test_discovery_rejects_transfers_checkpoint_and_partial_status(self):
        for args in [('import',), ('export',), ('checkpoint',), ('status', 'article.txt')]:
            with self.subTest(args=args), self.assertRaisesRegex(ValueError, '--discover requires status'):
                self.run_sync(*args, discover=True)

    def test_cli_resolves_configured_full_from_repo_and_explicit_full_from_cwd(self):
        git(self.repo, 'config', '--local', 'td2sync.full', '../full')
        with contextlib.chdir(self.repo.parent):
            for extra in ([], ['--full', 'full']):
                argv = ['github_sync', 'status', '--repo', self.repo.name, *extra]
                with self.subTest(extra=extra), patch('sys.argv', argv), contextlib.redirect_stdout(io.StringIO()) as out:
                    main()
                    self.assertIn('0 differed.', out.getvalue())

    def test_both_directions_and_new_reviewed_files(self):
        (self.full / 'article.txt').write_bytes(b'full\r\n')
        (self.repo / 'image.bin').write_bytes(b'\0\n')
        (self.full / 'new.txt').write_bytes(b'new\n')
        report = self.run_sync('status')
        self.assertIn('export article.txt', report)
        self.assertIn('import image.bin', report)
        self.assertNotIn('new.txt', report)
        self.run_sync('export')
        self.assertFalse((self.repo / 'new.txt').exists())
        self.run_sync('export', 'new.txt')
        self.run_sync('import')
        self.assertEqual((self.full / 'image.bin').read_bytes(), b'\0\n')
        self.assertEqual((self.repo / 'article.txt').read_text(), 'full\n')
        with self.assertRaises(ValueError):
            self.run_sync('checkpoint')
        git(self.repo, 'add', '.')
        git(self.repo, 'commit', '-qm', 'both sides')
        self.run_sync('checkpoint')
        self.assertEqual(git(self.repo, 'rev-parse', BASE_REF), git(self.repo, 'rev-parse', 'HEAD'))
        self.assertIn('0 differed', self.run_sync('status'))

    def test_conflicts_deletions_and_private_paths(self):
        (self.repo / 'article.txt').write_text('one')
        (self.full / 'article.txt').write_text('two')
        (self.full / 'image.bin').unlink()
        with self.assertRaises(ValueError):
            self.run_sync('export')
        self.assertEqual((self.repo / 'article.txt').read_text(), 'one')
        self.assertTrue((self.repo / 'image.bin').is_file())
        self.assertIn('review-deletion image.bin', self.run_sync('status'))
        for path in ('private/example.txt', '.gitignore', '../other', '.git/config'):
            with self.subTest(path=path), self.assertRaises(ValueError):
                self.run_sync('export', path)

    def test_incoming_deletion_in_a_commit_and_untracked_collision(self):
        git(self.repo, 'rm', 'article.txt')
        (self.repo / 'new.txt').write_text('collaborator')
        git(self.repo, 'add', 'new.txt')
        git(self.repo, 'commit', '-qm', 'incoming')
        (self.full / 'new.txt').write_text('local draft')
        report = self.run_sync('status')
        self.assertIn('review-deletion article.txt', report)
        self.assertIn('conflict new.txt', report)
        with self.assertRaises(ValueError):
            self.run_sync('import')
        self.assertTrue((self.full / 'article.txt').exists())

    def test_private_directory_and_registered_asset_cannot_cross_checkouts(self):
        publishing = self.full / 'publishing'
        (publishing / 'registry.json').write_text(json.dumps(
            {'entries': [{'kind': 'assets', 'source': 'IMAGE.bin'}]}), encoding='utf8')
        (publishing / 'distribution-holds.json').write_text(json.dumps(
            {'schema_version': 1, 'asset_holds': [], 'local_only_paths': ['Internal']}), encoding='utf8')
        (self.full / 'internal').mkdir()
        (self.full / 'internal/notes.txt').write_bytes(b'private')
        (self.full / 'image.bin').write_bytes(b'original')
        (self.full / 'article.txt').write_bytes(b'public\n')
        self.assertIn('distribution-hold image.bin', self.run_sync('status'))
        tree = public_tree(self.repo, {}, [PurePosixPath('IMAGE.bin')])
        self.assertNotIn('image.bin', tree)
        self.assertIn('article.txt', tree)
        for action in ('export', 'import'):
            for name in ('internal/notes.txt', 'image.bin'):
                with self.subTest(action=action, name=name), self.assertRaisesRegex(ValueError, 'Local or manually'):
                    self.run_sync(action, 'article.txt', name)
        self.assertEqual((self.repo / 'article.txt').read_bytes(), b'first\n')
        self.assertFalse((self.repo / 'internal/notes.txt').exists())
        self.assertEqual((self.repo / 'image.bin').read_bytes(), b'\0\r\n')
        self.assertEqual((self.full / 'image.bin').read_bytes(), b'original')
        with self.assertRaisesRegex(ValueError, 'still tracks distribution holds'):
            self.run_sync('checkpoint')

    def test_renaming_held_bytes_cannot_bypass_the_digest_check(self):
        content = b'held asset'
        holds = {'schema_version': 1, 'local_only_paths': [], 'asset_holds': [
            {'reason': 'test', 'assets': {'original': hashlib.sha256(content).hexdigest()}}]}
        (self.full / 'publishing/distribution-holds.json').write_text(json.dumps(holds), encoding='utf8')
        (self.full / 'renamed.bin').write_bytes(content)
        self.assertIn('distribution-hold renamed.bin', self.run_sync('status', 'renamed.bin'))
        with self.assertRaisesRegex(ValueError, 'Resolve the listed paths'):
            self.run_sync('export', 'renamed.bin')
        self.assertFalse((self.repo / 'renamed.bin').exists())

    def test_public_docs_gate_checks_complete_proposed_tree_before_writing(self):
        (self.full / 'article.txt').write_text('updated')
        guide = self.full / 'guide.md'
        guide.write_text('[See here][one]\n\n[one]: private/data.md#details\n', encoding='utf8')
        (self.full / 'private').mkdir()
        (self.full / 'private/data.md').write_text('# Details')
        with self.assertRaisesRegex(ValueError, 'missing target'):
            self.run_sync('export', 'article.txt', 'guide.md')
        self.assertEqual((self.repo / 'article.txt').read_bytes(), b'first\n')
        self.assertFalse((self.repo / 'guide.md').exists())
        guide.write_text('[Options](more.md#options)\n')
        (self.full / 'more.md').write_text('# Options\n')
        with self.assertRaisesRegex(ValueError, 'missing target'):
            self.run_sync('export', 'guide.md')
        self.run_sync('export', 'guide.md', 'more.md')

    def test_unrelated_public_document_blocks_partial_export_and_import(self):
        name = 'README.md'
        (self.repo / name).write_text('<!-- use D:/private -->\n', encoding='utf8')
        git(self.repo, 'add', name)
        for action in ('export', 'import'):
            with self.subTest(action=action), self.assertRaisesRegex(ValueError, 'private path'):
                self.run_sync(action, 'article.txt')

    def test_immutable_resource_digest_is_not_a_private_candidate_number(self):
        row = dict(title='Gadget:TD2EnemyAtlasRuntime-'+'c'*20+'.js', namespace=2300,
                   candidate_sha256='c'*64, content_hash='d'*64, reviewed_by='reviewer',
                   candidate_id='private batch')
        source = dict(schema_version=1, target='test', entries=[row])
        projected, = public_data.project(public_data.BASELINE, source)['entries']
        self.assertEqual(projected['candidate_sha256'], 'c'*64)
        self.assertEqual(projected['content_hash'], 'd'*64)
        self.assertNotIn('candidate_id', projected)
        for value in ['batch 123', 'a'*63, 12, None]:
            row['candidate_sha256'] = value
            with self.subTest(value=value), self.assertRaisesRegex(ValueError, 'digest'):
                public_data.project(public_data.BASELINE, source)

    def test_publishing_projection_migrates_in_place_without_rewriting_the_source(self):
        baseline = dict(schema_version=1, target='test', entries=[dict(
            title='File:Sample.png', namespace=6, page_id=314, revision_id=42, file_revision='sample',
            content_hash='f' * 64, published_at='2026-01-02T12:34:56Z', status='PUBLISHED_VERIFIED',
            reviewed_by='someone', receipt='publishing/history/test.json', other_notes='sensitive')])
        registry = dict(schema_version=1, target='test', mode='MANUAL', entries=[dict(
            id='page', title='Page', source='wiki/pages/page.wiki', kind='pages', ownership='manual',
            asset_relationships=['icon'], change_reason='a private reason', private_record='example')])
        sources = {public_data.BASELINE: json.dumps(baseline).encode(), public_data.REGISTRY: json.dumps(registry).encode()}
        # Simulate an existing checkpoint before applying the projection rules.
        (self.repo / 'publishing').mkdir()
        for name, data in sources.items():
            (self.full / name).write_bytes(data)
            (self.repo / name).write_bytes(data)
        git(self.repo, 'add', 'publishing')
        git(self.repo, 'commit', '-qm', 'old state')
        git(self.repo, 'update-ref', BASE_REF, 'HEAD')
        with self.assertRaisesRegex(ValueError, 'Unfiltered publishing'):
            self.run_sync('export', public_data.BASELINE)
        self.assertEqual((self.repo / public_data.BASELINE).read_bytes(), sources[public_data.BASELINE])
        report = self.run_sync('export', *sources)
        for name, data in sources.items():
            self.assertIn('export ' + name, report)
            self.assertEqual((self.full / name).read_bytes(), data)
        row, = load_state(self.repo / public_data.BASELINE, 'test').values()
        self.assertEqual(row, {k: public_data.WITHHELD if k == 'reviewed_by' else v
                               for k, v in baseline['entries'][0].items() if k not in {'receipt', 'other_notes'}})
        row, = json.loads((self.repo / public_data.REGISTRY).read_bytes())['entries']
        self.assertEqual(row, {k: public_data.WITHHELD if k == 'change_reason' else v
                               for k, v in registry['entries'][0].items() if k != 'private_record'})
        self.assertIn('0 differed', self.run_sync('status'))
        git(self.repo, 'add', 'publishing')
        git(self.repo, 'commit', '-qm', 'share metadata')
        self.run_sync('checkpoint')
        baseline['entries'][0]['reviewed_by'] = 'another reviewer'
        source = json.dumps(baseline).encode()
        (self.full / public_data.BASELINE).write_bytes(source)
        self.assertIn('0 differed', self.run_sync('status'))
        with self.assertRaisesRegex(ValueError, 'cannot be imported'):
            self.run_sync('import', public_data.BASELINE)
        public = self.repo / public_data.BASELINE
        edited = json.loads(public.read_bytes())
        edited['entries'][0]['revision_id'] += 1
        public.write_text(json.dumps(edited))
        self.assertIn('review-projection ' + public_data.BASELINE, self.run_sync('status'))
        for action in ('export', 'import'):
            with self.subTest(action=action), self.assertRaisesRegex(ValueError, 'Resolve the listed paths'):
                self.run_sync(action)
        self.assertEqual((self.full / public_data.BASELINE).read_bytes(), source)
        self.assertEqual(json.loads(public.read_bytes()), edited)
        baseline['entries'][0]['revision_id'] += 2
        (self.full / public_data.BASELINE).write_bytes(json.dumps(baseline).encode())
        self.assertIn('conflict ' + public_data.BASELINE, self.run_sync('status'))

    def test_json_gate_checks_the_entire_tree_before_writing(self):
        name = 'data.json'
        (self.full / 'article.txt').write_bytes(b'updated')
        payload = json.dumps({'items': [{'note': 'candidate 1234'}]})
        (self.full / name).write_text(payload)
        with self.assertRaisesRegex(ValueError, 'public JSON'):
            self.run_sync('export', 'article.txt', name)
        self.assertFalse((self.repo / name).exists())
        (self.repo / name).write_text(payload)
        with self.assertRaisesRegex(ValueError, 'public JSON'):
            self.run_sync('export', 'article.txt')
        self.assertEqual((self.repo / 'article.txt').read_bytes(), b'first\n')
        (self.full / 'article.txt').write_bytes(b'first\n')
        git(self.repo, 'add', name)
        git(self.repo, 'commit', '-qm', 'blocked record')
        checkpoint = git(self.repo, 'rev-parse', BASE_REF)
        with self.assertRaisesRegex(ValueError, 'public JSON'):
            self.run_sync('checkpoint')
        self.assertEqual(git(self.repo, 'rev-parse', BASE_REF), checkpoint)

    def test_projection_rechecks_private_source_even_when_public_fields_are_unchanged(self):
        name = public_data.BASELINE
        source = self.full / name
        source.write_text(json.dumps({'entries': [{'reviewed_by': 'first'}]}))
        changed = json.dumps({'entries': [{'reviewed_by': 'second'}]})
        with patch('tools.public_docs.check', side_effect=lambda *_: source.write_text(changed)):
            with self.assertRaisesRegex(ValueError, 'Changed during sync'):
                self.run_sync('export', name)
        self.assertEqual(source.read_text(), changed)
        self.assertEqual(list((self.repo / name).parent.iterdir()), [])
