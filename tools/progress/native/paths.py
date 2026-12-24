"""Paths for one isolated native review, supplied by tools.progress.review."""
import json
import os
from pathlib import Path

FORMAL = Path(__file__).resolve().parents[3]
CURRENT = FORMAL / 'resources/game/current'
RAW = CURRENT / 'raw_files'
OUT = Path(os.environ['TD2_PROGRESS_REVIEW']).resolve(strict=True)
SESSIONS = {key: Path(path) for key, path in json.loads((OUT / 'sessions.json').read_text('utf8')).items()}
BAKED = SESSIONS['baked'] / 'export/raw_files/hunter/baked_maps'
