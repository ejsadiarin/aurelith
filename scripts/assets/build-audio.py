#!/usr/bin/env python3
"""Instruments and nature for the places (#134), from CC0 recordings.

VCSL (instruments) and BigSoundBank (nature) -> public/assets/audio/{music,nature}/*.ogg + src/audio/samples.json
(the measured pitch of every note, so the sampler plays in tune). Raw files stay in .cache/assets-src/audio.
python3 scripts/assets/build-audio.py [music|nature|<loop> …]
"""
import json, re, subprocess, sys, urllib.parse
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
RAW, OUT = ROOT / '.cache/assets-src/audio', ROOT / 'public/assets/audio'
VCSL = 'https://raw.githubusercontent.com/sgossner/VCSL/master/'
RATE = 44100
NAMES = {n: i for i, n in enumerate(['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'])}

# instrument: (folder, file name with {n}, notes, seconds kept, octave the library's names are off by)
Z, E, I = 'Chordophones/Zithers/', 'Aerophones/Edge-blown Aerophones/', 'Idiophones/Struck Idiophones/'
MUSIC = {
    'piano': (Z + 'Upright Piano, Knight/Sustains', 'Player_vl1_rr1_{n}.wav', 'F0 A0 C#1 F1 A1 C#2 F2 A2 C#3 F3 A3 C#4 F4 A4 C#5 F5', 7),
    'harp': ('Chordophones/Composite Chordophones/Folk Harp', 'EWHarp_Normal_{n}_v2_RR1.wav', 'E1 G#1 C2 E2 G#2 C3 E3 G#3 C4 E4 G#4 C5 E5', 5),
    'tranh': (Z + 'Dan Tranh/Normal', '{n}_mf_1.wav', 'D#2 G#2 B1 D#3 G#3 B3 D#4 G#4 B4', 4),
    'recorder': (E + 'Baroque Alto Recorder/SusVib', 'AltRecorder_SusVib_{n}_rr1_Main.wav', 'F3 A#3 D4 F#4 A#4 D5', 6),
    'harmonica': ('Aerophones/Free Aerophones/Harmonica-Hohner-Special20-C/Sustains/Soft', 'Hohner-Special20_Soft_{n}.wav', 'C3 E3 G3 C4 E4 G4 C5 E5', 4),
    'kalimba': ('Idiophones/Plucked Idiophones/Kalimba, Kenya', 'Mbira6_Normal_MainSpirit_{n}_vl3_rr2.wav', 'B2_k8 F#3_k5 B3_k3 D#4_k13 F#4_k14', 4),
    'glass': ('Idiophones/Friction Idiophones/Wine Glasses/Sustains/Slow', '{n}_Main.wav', 'glass1_D#4_Slow_1 glass2_F#4_Slow_1 glass3_A#4_Slow_1 glass4_D5_Slow_2', 10),
    'bowed': (I + 'Vibraphone/Bowed', 'Vibes_bowed_{n}_rr1_Main.wav', 'A2 E3 G3 D4 A4 E5', 8),
    'chimes': (I + 'Hand Chimes', 'sus_{n}_r01_main.wav', 'C3 E3 G#3 C4 E4 G#4 C5 E5 G#5', 6),
    'glock': (I + 'Glockenspiel', 'glock_soft_{n}.wav', 'G4_01 C5_02 G5_01 C6_01 G6_01', 4),
    'strum': ('Chordophones/Composite Chordophones/Strumstick/Finger', 'Strumstick_Finger_{n}_vl2_rr1.wav', 'Str1_Main_D2 Str1_Main_F#2 Str2_Main_A2 Str2_Main_C#3 Str3_Main_E3 Str3_Main_G3 Str3_Main_B3 Str3_Main_D4 Str3_Main_F#4 Str3_Main_A4', 4),
    'marimba': (I + 'Marimba', 'Marimba_hit_Outrigger_{n}_med_01.wav', 'F1 C2 G2 B2 F3 C4 G4 B4 F5 C6', 3),
    'organ': (E + 'Pipe Organ/Quiet', 'NT5_Man3Quiet_{n}_rr1.wav', 'C2 F#2 C3 F#3 C4 F#4 C5', 8),
}
# loop: (id, start, seconds, high-pass Hz)
NATURE = {
    'morning': ('2749', 30, 44, 350), 'spring': ('2715', 20, 40, 500), 'dusk': ('1859', 40, 44, 400), 'cricket': ('1020', 2, 26, 1500),
    'nightingale': ('0315', 10, 60, 700), 'brook': ('0864', 10, 36, 150), 'lap': ('1445', 30, 44, 90), 'fire': ('2855', 30, 40, 60),
    'surf': ('0698', 10, 60, 45), 'coldwind': ('0147', 10, 60, 100),
    'rain': ('1019', 10, 30, 160), 'rainleaf': ('1289', 5, 26, 900), 'rainroof': ('2679', 2, 26, 120), 'rainwater': ('1290', 5, 26, 250),
}
CALLS = {'owl': ('1763', 0, 9, 200), 'robin': ('1667', 0, 3, 1000), 'gull': ('2573', 0, 7, 500), 'blackbird': ('3483', 0, 4, 900)}

def fetch(url, to):
    if not to.exists():
        to.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(['curl', '-sfL', '-m', '180', '--retry', '2', '-o', str(to) + '.part', url], check=True); Path(str(to) + '.part').rename(to)
    return to
def read(p, ch=2):
    b = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(p), '-f', 'f32le', '-ac', str(ch), '-ar', str(RATE), '-'], capture_output=True, check=True).stdout
    return np.frombuffer(b, np.float32).reshape(-1, ch).copy()
def write(p, x, q):
    p.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', str(x.shape[1]), '-ar', str(RATE), '-i', '-', '-c:a', 'libvorbis', '-q:a', str(q), '-map_metadata', '-1', str(p)], input=x.astype(np.float32).tobytes(), check=True)
def highpass(x, hz):
    f = np.fft.rfft(x, axis=0); w = np.fft.rfftfreq(len(x), 1 / RATE); f *= (1 / np.sqrt(1 + (hz / np.maximum(w, 1e-3)) ** 6))[:, None]; return np.fft.irfft(f, len(x), axis=0)

def pitch(x, near):
    """MIDI pitch: the harmonic comb that fits best close to `near`."""
    m = x.mean(1); a = np.argmax(np.abs(m)) + int(.08 * RATE); s = m[a:a + RATE]; s = s * np.hanning(len(s)); n = 1 << 19
    sp = np.abs(np.fft.rfft(s, n)); grid = near + np.arange(-1.5, 1.5, .01); f = 440 * 2 ** ((grid - 69) / 12)
    score = np.zeros(len(grid))
    for k, w in ((1, 1), (2, .7), (3, .5), (4, .35), (5, .2)):
        i = f * k * n / RATE; ok = i < len(sp) - 2; score[ok] += w * np.sqrt(sp[i[ok].astype(int)])
    return float(grid[np.argmax(score)])

def note(job):
    name, n = job; folder, pat, _, secs = MUSIC[name]
    file = pat.replace('{n}', n); src = fetch(VCSL + urllib.parse.quote(f'{folder}/{file}'), RAW / 'vcsl' / name / file.replace('#', 's'))
    x = read(src); m = re.search(r'([A-G]#?)(-?\d)', n if not n.startswith('glass') else n.split('_', 1)[1]); near = NAMES[m[1]] + 12 * (int(m[2]) + 2)  # the library counts octaves from C3 = middle C
    env = np.abs(x).max(1); on = max(0, int(np.argmax(env > env.max() * .02)) - int(.004 * RATE)); x = x[on:on + int(secs * RATE)]
    p = pitch(x, near)
    fade = min(len(x), int(1.2 * RATE)); x[-fade:] *= (np.cos(np.linspace(0, np.pi, fade)) * .5 + .5)[:, None]
    x[:44] *= np.linspace(0, 1, 44)[:, None]
    # every note as loud as the next: the score decides, not the microphone
    loud = np.sqrt((x[:int(1.0 * RATE)] ** 2).mean()); x *= min(.09 / max(loud, 1e-6), .9 / np.abs(x).max())
    if name != 'piano': x = x.mean(1, keepdims=True)  # the room places them; half the memory
    out = f'{name}_{round(p)}.ogg'; write(OUT / 'music' / out, x, 2)
    return name, round(p), round(p, 2), near

def loop(job):
    name, (sid, at, secs, hp) = job; blend = 4; is_call = name in CALLS
    x = read(fetch(f'https://bigsoundbank.com/UPLOAD/ogg/{sid}.ogg', RAW / 'bigsoundbank' / f'{sid}.ogg'))
    x = highpass(x, hp); long = int((secs + blend) * RATE)
    if not is_call:  # the calmest stretch: no bumps, no passing car
        starts = range(int(min(at, 3) * RATE), max(1, len(x) - long), 2 * RATE); at = min(starts, key=lambda s: np.abs(x[s:s + long]).max() / np.sqrt((x[s:s + long] ** 2).mean())) / RATE
    x = x[int(at * RATE):int((at + secs + (0 if is_call else blend)) * RATE)]
    if is_call: x[-4000:] *= np.linspace(1, 0, 4000)[:, None]; x *= .5 / np.abs(x).max()
    else:
        n = len(x) - blend * RATE; k = np.linspace(0, np.pi / 2, blend * RATE)[:, None]; tail = x[n:]; x = x[:n]; x[:blend * RATE] = x[:blend * RATE] * np.sin(k) + tail * np.cos(k)
        x = .9 * np.tanh(x * {'fire': .03}.get(name, .07) / np.sqrt((x ** 2).mean()) / .9)
    write(OUT / 'nature' / f'{name}.ogg', x, 2)
    return name, round(float(np.sqrt((x ** 2).mean())), 3), round(float(np.abs(x).max()), 2), round(len(x) / RATE, 1)

what = sys.argv[1:] or ['music', 'nature']; only = set(what) - {'music', 'nature'}; table = ROOT / 'src/audio/samples.json'
if 'music' in what:
    jobs = [(k, n) for k, v in MUSIC.items() for n in v[2].split()]; notes = {}
    with ThreadPoolExecutor(8) as ex:
        for name, key, p, near in ex.map(note, jobs): notes.setdefault(name, {})[key] = p; print(f'{name:10} named {near:3} plays {p:6.2f}', '' if abs(p - near) < .5 else '  <-- check')
    table.write_text(json.dumps({k: dict(sorted(v.items())) for k, v in notes.items()}, indent=1) + '\n')
if 'nature' in what or only:
    with ThreadPoolExecutor(8) as ex:
        for r in ex.map(loop, [j for j in [*NATURE.items(), *CALLS.items()] if not only or j[0] in only]): print(*r)
