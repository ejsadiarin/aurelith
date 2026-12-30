"""python -m forge [family…]: build designed sounds into public/assets/audio/sfx. Run from scripts/assets."""
import multiprocessing, subprocess, sys, zlib
from concurrent.futures import ProcessPoolExecutor
from . import dsp
from .elements import ELEMENTS
from .hits import HITS
from .warden import WARDEN, WIDE
from .dragon import DRAGON

OUT = dsp.SRC.parents[2] / 'public/assets/audio/sfx'
ALL = {**HITS, **ELEMENTS, **WARDEN, **DRAGON}
#: Beds and big moments keep their width; a hit is a point in the world, its panner gives it a side.
STEREO = {'dragon_call', 'warden_roar', 'warden_swing', 'warden_slam', 'warden_draw', 'light_bloom', 'thunder_crack', 'thunder_roll', 'fire_loop', 'water_loop', 'cyclone_loop', 'wind_loop', 'zol_big', 'zol_grand', 'zol_draw', 'purple_draw', 'purple_blast', 'wave', 'wind_gust', 'wind_slash', 'fire_roar', 'fire_blast', 'blast'} | WIDE

# The Warden's long, dark sounds have little above 8 kHz to keep: half the bytes, nothing lost (WIDE).
def one(job):
    fam, i = job; want, _, make = ALL[fam]; dsp.reseed(zlib.crc32(f'{fam}{i}'.encode())); x = make(i); np = dsp.np
    if fam not in STEREO and x.ndim == 2: x = x.mean(1)
    if not fam.endswith('_loop'):
        e = dsp.env(x if x.ndim == 1 else x.mean(1), 10); on = np.nonzero(e > e.max() * dsp.db(-52))[0]; x = dsp.fade(x[:on[-1] + 480], .0005, .06)
    x = dsp.level(x, want); f = OUT / f'{fam}_{i}.ogg'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', '48000', '-ac', str(x.ndim), '-i', '-', '-map_metadata', '-1', '-fflags', '+bitexact', '-c:a', 'libvorbis', '-q:a', '2' if fam in WIDE else '5', str(f)], input=x.astype('float32').tobytes(), check=True)
    m = x if x.ndim == 1 else x.mean(1); P = np.abs(np.fft.rfft(m)) ** 2; q = np.fft.rfftfreq(len(m), 1 / dsp.R); s = P.sum()
    return f'{fam}_{i:<3}'.ljust(18) + f'{len(m) / dsp.R:5.2f}s {dsp.lufs(x):6.1f} LUFS peak {20 * np.log10(np.abs(x).max()):5.1f}  low {100 * P[q < 150].sum() / s:3.0f}%  >2k {100 * P[q > 2000].sum() / s:3.0f}%  >5k {100 * P[q > 5000].sum() / s:4.1f}%  >8k {100 * P[q > 8000].sum() / s:4.1f}%  {f.stat().st_size / 1024:4.0f} KB'

if __name__ == '__main__':
    only = sys.argv[1:]; jobs = [(k, i) for k, (_, n, _) in ALL.items() if not only or k in only for i in range(n)]
    with ProcessPoolExecutor(6, multiprocessing.get_context('fork')) as ex:
        for line in ex.map(one, jobs): print(line, flush=True)
