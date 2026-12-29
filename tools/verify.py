"""Run the maintained offline checks and record one comparable result bundle."""
import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import time
import uuid

from tools.process_metrics import snapshot


ROOT = Path(__file__).resolve().parents[1]
PYTHON_SUITES = {'version-smoke', 'enemy-atlas-product', 'python-tests', 'weapon-resources'}
NODE_SUITES = {'node-tests', 'loadout-compatibility'}


def test_statistics(name, text):
    """A zero exit code alone does not certify a test run."""
    stats = dict(tests=None, skipped=0)
    if name in PYTHON_SUITES:
        counts = re.findall(r'^Ran ([0-9]+) tests? in [0-9]+(?:\.[0-9]+)?s$', text, re.MULTILINE)
        endings = re.findall(r'^(?:OK|FAILED|NO TESTS RAN)(?: \([^\n]*\))?$', text, re.MULTILINE)
        if len(counts) != 1 or len(endings) != 1:
            stats['statistics_error'] = 'Incomplete or ambiguous unittest summary'
        else:
            stats['tests'] = int(counts[0])
            skipped = re.search(r'\bskipped=(\d+)', endings[0])
            stats['skipped'] = int(skipped[1]) if skipped else 0
            if not stats['tests'] or endings != ['OK']:
                stats['statistics_error'] = 'Expected a nonempty, fully passing unittest suite'
    elif name in NODE_SUITES:
        for key in ('tests', 'pass', 'fail', 'cancelled', 'skipped', 'todo'):
            lines = re.findall(r'^# ' + key + r'\b(.*)$', text, re.MULTILINE)
            if len(lines) != 1 or not re.fullmatch(r' [0-9]+', lines[0]):
                stats['statistics_error'] = 'Missing, malformed or duplicate TAP count: ' + key
                return stats
            stats[key] = int(lines[0])
        if (not stats['tests'] or stats['pass'] != stats['tests'] or
                any(stats[k] for k in ('fail', 'cancelled', 'skipped', 'todo'))):
            stats['statistics_error'] = 'Expected a nonempty, fully passing TAP suite'
    else:
        stats['skipped'] = max([int(value) for value in re.findall(r'\bskipped=(\d+)', text)] +
                               [int(value) for value in re.findall(r'^# skipped (\d+)$', text, re.MULTILINE)] + [0])
    return stats


def passed(row):
    if row['name'] in PYTHON_SUITES | NODE_SUITES and not row.get('tests'):
        return False
    return row['exit_code'] == 0 and not row['skipped'] and not row.get('statistics_error')


def output_directory(root, requested):
    """Create a fresh result directory under this checkout's dist tree."""
    path = root / (requested or ('dist/verify-' + datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ') + '-' + uuid.uuid4().hex[:6]))
    path = Path(os.path.abspath(path))
    if not path.is_relative_to(root / 'dist') or path == root / 'dist':
        raise ValueError('Verification output must be a fresh dist subdirectory')
    for parent in (path, *path.parents):
        if parent == root:
            break
        if parent.is_symlink() or parent.is_junction():
            raise ValueError('Verification output must not traverse links')
    path.mkdir(parents=True, exist_ok=False)
    return path


def run_step(root, output, env, name, command):
    """Record the real subprocess result and any skipped checks without hiding failures."""
    started = time.monotonic()
    log = output / (name + '.log')
    print(name + ' ...', flush=True)
    with log.open('w', encoding='utf8', newline='\n') as stream:
        with subprocess.Popen(command, cwd=root, env=env, stdout=stream, stderr=subprocess.STDOUT) as result:
            result.wait()
            metrics = snapshot(result._handle) if os.name == 'nt' else {}
    text = log.read_text('utf8', errors='replace')
    row = dict(name=name, command=command, exit_code=result.returncode, log=log.name,
               **test_statistics(name, text),
               seconds=round(time.monotonic() - started, 3), process=metrics)
    print(name + ': ' + ('passed' if passed(row) else 'incomplete' if result.returncode == 0 else 'failed'), flush=True)
    return row


def compare_artifacts(output):
    """Extract stable payload identities; timestamps and review-directory names are excluded."""
    result = {}
    manifest = output / 'publish/manifest.json'
    if manifest.is_file():
        result['publishing'] = sorted([
            {key: row.get(key) for key in ('id', 'title', 'namespace', 'source', 'content_hash', 'ownership', 'operation', 'conflicts')}
            for row in json.loads(manifest.read_text('utf8'))['entries']], key=lambda row: row['id'])
    plan = output / 'frontend/resource-plan.json'
    if plan.is_file():
        result['frontend'] = sorted([
            {key: row.get(key) for key in ('title', 'source', 'sha256', 'status', 'operation', 'dependencies')}
            for row in json.loads(plan.read_text('utf8'))], key=lambda row: row['title'])
    return result


def record_result(output, node, checks, **details):
    summary = dict(schema_version=1, root=str(ROOT), python=sys.executable, node=node,
                   passed=bool(checks) and not details.get('not_run') and all(map(passed, checks)),
                   checks=checks, artifacts=compare_artifacts(output), publication_performed=False, **details)
    (output / 'result.json').write_text(json.dumps(summary, ensure_ascii=False, indent=2) + '\n', encoding='utf8', newline='\n')
    print(str(output / 'result.json'), flush=True)
    return 0 if summary['passed'] else 1


def main(argv=None):
    """Verify without changing maintained sources, binding an Entry or publishing anything."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', help='Fresh directory inside dist')
    parser.add_argument('--resources', action='store_true', help='Also test the installed game export, its manifest and registered resource inputs')
    parser.add_argument('--enemy-atlas-work', type=Path, metavar='DIR',
                        help='Also check the native, rendered and built products in dist/enemy-reader-<batch>')
    parser.add_argument('--preflight', action='store_true', help='Check generated inputs and assemble the offline release, skipping the remaining test suites')
    parser.add_argument('--simulator', type=Path, help='Include this Huiji simulator package in the same offline preflight')
    parser.add_argument('--public', action='store_true', help='Run the checks supported by the public checkout')
    args = parser.parse_args(argv)
    if args.public and (args.resources or args.preflight or args.simulator or args.enemy_atlas_work):
        parser.error('--public cannot be combined with --resources, --preflight, --simulator or --enemy-atlas-work')
    output = output_directory(ROOT, args.output)
    temporary = output / 'tmp'
    temporary.mkdir()
    env = dict(os.environ, PYTHONUTF8='1', PYTHONDONTWRITEBYTECODE='1', TD2_PYTHON=sys.executable,
               TEMP=str(temporary), TMP=str(temporary), TD2_GAME_RESOURCES_TEST_TMP=str(temporary),
               TD2_ASSET_LIBRARY_TEST_TMP=str(temporary))
    if not env.get('TD2_LUA_TEST_PATH') and (ROOT / '.cache/python').is_dir():
        env['TD2_LUA_TEST_PATH'] = str(ROOT / '.cache/python')
    node = shutil.which('node')
    if not node:
        raise RuntimeError('Node.js is required')
    python = [sys.executable, '-B', '-X', 'utf8']
    dependency_check = "import os,sys; sys.path.insert(0,os.environ.get('TD2_LUA_TEST_PATH','')); import PIL; from PIL import features; from lupa.lua51 import LuaRuntime; import importlib.metadata as m; assert m.version('lupa')=='2.6'; assert features.check('webp'); print('Python, Pillow/WebP and Lua 5.1 dependencies available')"
    if args.public:
        from tools.public_checks import run
        checks, details = run(ROOT, output, python, node, dependency_check,
                              lambda name, command: run_step(ROOT, output, env, name, command))
        return record_result(output, node, checks, **details)
    integration = ("from tools.asset_import.text_library import TextLibrary; from tools.asset_import.library import Library; "
                   "t=TextLibrary().query(limit=1); a=Library(); assert not t['issues'],t['issues']; "
                   "assert not a.issues,a.issues; print('Registered sources',len(t['sources']),len(a.records))")
    steps = [('dependencies', python + ['-c', dependency_check])]
    if args.enemy_atlas_work:
        steps.append(('enemy-atlas-product', python + ['-m', 'tools.verify_tests', 'enemy-atlas-product']))
    steps += [
        ('identity', python + ['-m', 'tools.identity']),
        ('version-smoke', python + ['-m', 'tools.verify_tests', 'smoke']),
        ('enemy-atlas', python + ['-m', 'tools.enemy_reader.production', '--check']),
        ('tier-range', python + ['-m', 'tools.tier_range', 'check']),
        ('talents', python + ['-m', 'tools.talents', 'check']),
        ('player-catalog', python + ['-m', 'tools.equipment.admission', '--default-inputs']),
        ('brand-generation', python + ['-m', 'tools.brand_sets', 'check']),
        ('gear-generation', [node, 'tools/gear_sets/generate.cjs', 'check']),
        ('editor-data', [node, 'tools/equipment/catalog.cjs', 'check']),
        ('exotic-generation', [node, 'tools/exotic_gear/generate.cjs', 'check']),
        ('weapon-generation', python + ['-m', 'tools.equipment.weapons', 'check']),
        ('weapon-dismantling', python + ['-m', 'tools.equipment.weapon_dismantle', 'check']),
        ('prototype-topic', python + ['-m', 'tools.prototype_topic', 'check']),
        ('resource-topic', python + ['-m', 'tools.resource_topic', 'check']),
        ('equipment-query', python + ['-m', 'tools.equipment_query', 'check']),
        ('season-topic', python + ['-m', 'tools.season_topic', 'check']),
        ('progress-topic', python + ['-m', 'tools.progress', 'check']),
        ('skill-generation', python + ['-m', 'tools.skills', 'check']),
        ('search-generation', python + ['-m', 'tools.search_pages', 'check']),
    ]
    if args.resources:
        steps += [
            ('prototype-resources', python + ['-m','tools.equipment.prototypes','check']),
            ('simulator-resources', python + ['-m', 'tools.damage_simulator', 'check']),
            ('combat-resources', python + ['-m', 'tools.damage_simulator.combat_catalog', 'check']),
            ('threat-resources', python + ['-m', 'tools.damage_simulator.threat_catalog', 'check']),
            ('weapon-resources', python + ['-m', 'unittest', 'discover', '-s', 'tests', '-p', 'resource_*.py', '-v']),
            ('resource-manifest', python + ['-m', 'tools.game_resources', 'status']),
            ('registered-resources', python + ['-c', integration]),
        ]
    steps += [
        ('editor-build', [node, 'ui/editor/production/build.cjs', str(output/'frontend')]),
        ('reader-assembly', python + ['-m', 'tools.brand_sets.production', '--output', str(output/'frontend')]),
        ('publish-build', python + ['-m', 'tools.publish', 'build', '--output', (output/'publish').relative_to(ROOT).as_posix()]),
        ('publish-prepare', python + ['-m', 'tools.publish', 'prepare', '--bundle', str(output/'publish'),
                                      '--frontend', str(output/'frontend')]
                            + (['--simulator', str(args.simulator.resolve())] if args.simulator else [])),
    ]
    if not args.preflight:
        from tools.verify_tests import node_test_files
        node_tests = node_test_files(ROOT)
        manifest = output / 'assets-manifest.json'
        tap = [node, '--test', '--test-reporter=tap', '--test-concurrency=1']
        steps += [('loadout-manifest', python + ['-c', 'from tools.damage_simulator.wiki_ui import write_manifest; '
                                               'from pathlib import Path; import sys; write_manifest(Path(sys.argv[1]))', str(manifest)]),
                  ('loadout-compatibility', tap + ['tests/test_wiki_loadouts.mjs', 'simulator/compat/d2bt/test/compat.test.mjs']),
                  ('node-tests', tap + node_tests),
                  ('python-tests', python + ['-m', 'tools.verify_tests', 'remaining'])]
    checks = []
    for name, command in steps:
        step_env = env
        if name == 'enemy-atlas-product':
            step_env = dict(env, TD2_ATLAS_WORK=str(ROOT / args.enemy_atlas_work))
        elif name == 'loadout-compatibility':
            step_env = dict(env, D2BT_WIKI_MANIFEST=str(manifest))
        row = run_step(ROOT, output, step_env, name, command)
        if name == 'enemy-atlas-product':
            row['work'] = step_env['TD2_ATLAS_WORK']
            if 'TD2_ATLAS_PRODUCT' in step_env:
                row['product'] = step_env['TD2_ATLAS_PRODUCT']
        checks.append(row)
        if not passed(row):
            break
    return record_result(output, node, checks, mode='preflight' if args.preflight else 'full',
                         not_run=[name for name, _ in steps[len(checks):]])


if __name__ == '__main__':
    raise SystemExit(main())
