"""Enemy atlas, source extraction, Reader and Wiki resources."""
from tools.identity import ROOT


def workspace(value):
    p = ROOT / value
    if p.parent != ROOT / 'dist' or not p.name.startswith('enemy-reader-') or p.resolve() != p:
        raise ValueError('Use a dedicated dist/enemy-reader-* directory')
    return p


def add_work_argument(parser):
    parser.add_argument('--work', required=True, type=workspace, metavar='DIR',
                        help='Atlas workspace under dist/enemy-reader-<batch>')
