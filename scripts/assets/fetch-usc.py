"""Fetch recordings of the USC Optical Sound Effects Library (Gold, Red and SSE; CC0) from the
Internet Archive into .cache/assets-src/audio/usc/<key>.flac. One request at a time per worker, two workers.

  python3 scripts/assets/fetch-usc.py            # everything in usc.json that is missing
"""
import json, pathlib, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / '.cache/assets-src/audio/usc'
LIST = json.loads((pathlib.Path(__file__).parent / 'usc.json').read_text())
OUT.mkdir(parents=True, exist_ok=True)

def get(job):
    key, (item, name) = job
    to = OUT / f'{key}.flac'
    if to.exists(): return
    url = f'https://archive.org/download/{item}/{urllib.parse.quote(name)}'
    data = urllib.request.urlopen(url, timeout=90).read()
    if data[:4] != b'fLaC': raise SystemExit(f'{key}: not a FLAC')
    to.write_bytes(data)
    print(f'{key:16} {len(data) / 1e6:5.1f} MB', flush=True)
    time.sleep(.3)

with ThreadPoolExecutor(2) as ex: list(ex.map(get, LIST.items()))
