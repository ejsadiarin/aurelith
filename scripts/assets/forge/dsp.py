"""The bench of the sound forge: loading, cutting on the attack, giving old recordings their top
back, small synthesized detail (grains, drops, splinters, sparks), a room, loudness. Mono float32
at 48 kHz unless a name says stereo (n, 2)."""
import functools, pathlib, subprocess
import numpy as np
from scipy import signal as sg

R = 48000
SRC = pathlib.Path(__file__).resolve().parents[3] / '.cache/assets-src/audio'
rng = np.random.default_rng(153)

def reseed(n): global rng; rng = np.random.default_rng(n)
def secs(t): return int(round(t * R))
def db(v): return 10 ** (v / 20)

@functools.lru_cache(maxsize=64)
def raw(path):
    p = SRC / (path if '/' in path else f'usc/{path}.flac')
    out = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(p), '-f', 'f32le', '-ac', '1', '-ar', str(R), '-'], capture_output=True)
    if out.returncode: raise SystemExit(f'{p}: {out.stderr.decode()[:200]}')
    x = np.frombuffer(out.stdout, np.float32).astype(np.float64); return x - x.mean()

# ---- filters
def hp(x, f, n=2): return sg.sosfilt(sg.butter(n, f, 'high', fs=R, output='sos'), x, axis=0)
def lp(x, f, n=2): return sg.sosfilt(sg.butter(n, min(f, R * .49), 'low', fs=R, output='sos'), x, axis=0)
def bp(x, a, b, n=2): return sg.sosfilt(sg.butter(n, [a, min(b, R * .49)], 'band', fs=R, output='sos'), x, axis=0)
def bell(x, f, g, q=1.):
    A = 10 ** (g / 40); w = 2 * np.pi * f / R; al = np.sin(w) / (2 * q); c = np.cos(w)
    b = np.array([1 + al * A, -2 * c, 1 - al * A]); a = np.array([1 + al / A, -2 * c, 1 - al / A]); return sg.lfilter(b / a[0], a / a[0], x, axis=0)

# ---- shape
def fade(x, i=.001, o=.02):
    x = x.copy(); n = min(secs(i), len(x)); m = min(secs(o), len(x)); s = (slice(None),) + (None,) * (x.ndim - 1)
    if n: x[:n] *= (np.sin(np.linspace(0, np.pi / 2, n)) ** 2)[s]
    if m: x[-m:] *= (np.cos(np.linspace(0, np.pi / 2, m)) ** 2)[s]
    return x
def norm(x, peak=1.): return x * peak / (np.abs(x).max() + 1e-9)
def speed(x, r):
    if abs(r - 1) < 1e-3: return x
    n = int(len(x) / r); return np.interp(np.arange(n) * r, np.arange(len(x)), lp(x, R * .45 / r, 6) if r > 1 else x)
def env(x, ms=4): return np.sqrt(np.maximum(lp(x * x, 1000 / ms / 2, 1), 0))
def drive(x, g=2.): return np.tanh(norm(x) * g) / np.tanh(g)
def decay(n, t60): return 10 ** (-3 * np.arange(n) / R / t60)

def cut(path, at, t, rate=1., pre=.002, out=None, hi=40):
    """`t` seconds from the attack nearest to `at` in a recording, normalised."""
    x = raw(path); a = max(0, secs(at - .06)); s = x[a:secs(at + .09)]
    e = np.abs(hp(s, 200)); k = int(np.argmax(e > e.max() * .16)) if len(e) else 0
    y = x[max(0, a + k - secs(pre)):a + k + secs(t * rate)]
    return norm(fade(speed(hp(y, hi), rate), pre * .8, out if out is not None else t * .5))
def take(path, at, t, rate=1., i=.02, o=.1, hi=40): return norm(fade(speed(hp(raw(path)[secs(at):secs(at + t * rate)], hi), rate), i, o))

def whole(path, t, rate=1., nth=.3):
    """From a recording's first loud attack."""
    x = raw(path); e = np.abs(x); return cut(path, int(np.argmax(e > e.max() * nth)) / R, t, rate)

def put(*layers, t=None):
    """(sound, gain, seconds) laid over each other."""
    layers = [(l + (0,))[:3] if len(l) == 2 else l for l in layers]
    n = max(len(x) + secs(at) for x, _, at in layers); n = secs(t) if t else n
    st = any(x.ndim == 2 for x, _, _ in layers); y = np.zeros((n, 2) if st else n)
    for x, g, at in layers:
        if st and x.ndim == 1: x = np.stack([x, x], 1)
        k = secs(at); m = min(len(x), n - k)
        if m > 0: y[k:k + m] += x[:m] * g
    return y

# ---- brightness
def air(x, g=.5, frm=4500):
    """What the tape lost: noise that moves exactly as the recording's own upper band does, above it."""
    e = env(bp(x, frm * .35, frm), 1.5); n = hp(rng.standard_normal(len(x)), frm, 4); n = lp(n, 16000, 2)
    return x + n * e * g * 1.6
def excite(x, g=.3, f=2500): h = hp(x, f); return x + hp(np.tanh(h / (np.abs(h).max() + 1e-9) * 5), f * 1.6) * np.abs(h).max() * g
def snap(x, g=1., ms=3):
    """Sharper attack: the fast part of the envelope over the slow one."""
    f = env(x, ms) + 1e-4; s = env(x, ms * 14) + 1e-4; return x * (1 + g * np.clip(f / s - 1, 0, 4))
BANDS = np.array([60, 120, 250, 500, 1000, 2000, 4000, 8000, 14000])
def balance(x, want, most=14):
    """Bring the sound's octave balance to `want` (dB at BANDS), by at most `most` dB a band."""
    X = np.fft.rfft(x, axis=0); f = np.fft.rfftfreq(len(x), 1 / R); P = np.abs(X) ** 2; P = P if P.ndim == 1 else P.sum(1)
    have = np.array([10 * np.log10(P[(f >= b / 1.42) & (f < b * 1.42)].sum() + 1e-9) for b in BANDS])
    want = np.array(want, float); d = (want - want.max()) - (have - have.max()); d = np.clip(d - np.median(d), -most, most)
    g = db(np.interp(np.log2(np.maximum(f, 20)), np.log2(BANDS), d)); return np.fft.irfft(X * (g if X.ndim == 1 else g[:, None]), len(x), axis=0)

# ---- small detail
def noise(t): return rng.standard_normal(secs(t))
def grains(t, n, f=(2500, 9000), ms=(1, 5), shape=2.):
    """`n` specks of grit over `t` seconds, thick at first."""
    y = np.zeros(secs(t + .03))
    for u in rng.random(n) ** shape * t:
        m = secs(rng.uniform(*ms) / 1000); c = np.exp(rng.uniform(np.log(f[0]), np.log(f[1]))); k = np.arange(m)
        g = rng.standard_normal(m) * .5 + np.sin(2 * np.pi * c * k / R + rng.random() * 6); y[secs(u):secs(u) + m] += g * np.exp(-5 * k / m) * rng.pareto(2.5) * .3
    return norm(np.clip(y, -3, 3))
def drops(t, n, f=(500, 3800), shape=1.5):
    """Bubbles closing in water: short tones that rise as they die."""
    y = np.zeros(secs(t + .08))
    for u in rng.random(n) ** shape * t:
        m = secs(rng.uniform(.006, .035)); k = np.arange(m) / R; c = np.exp(rng.uniform(np.log(f[0]), np.log(f[1])))
        y[secs(u):secs(u) + m] += np.sin(2 * np.pi * c * (k + k * k * rng.uniform(4, 16))) * np.exp(-6 * k * R / m) * rng.uniform(.1, 1) ** 2
    return norm(y)
def cracks(t, n, f=(900, 6500), shape=1.6):
    """Fibres or ice giving way: hard clicks, each with a tiny body."""
    y = np.zeros(secs(t + .05))
    for u in rng.random(n) ** shape * t:
        m = secs(rng.uniform(.004, .02)); k = np.arange(m) / R; c = np.exp(rng.uniform(np.log(f[0]), np.log(f[1]))); g = rng.standard_normal(m) * np.exp(-k * 1500)
        for h in (1, 1.71, 2.63): g += np.sin(2 * np.pi * c * h * k) * np.exp(-k * rng.uniform(250, 700)) * .5 / h
        y[secs(u):secs(u) + m] += g * rng.uniform(.15, 1) ** 1.6
    return norm(y)
def glass(t, n=14, f=(1800, 9500), t60=(.03, .16)):
    """Bodies of ice: dense inharmonic partials, gone at once; no single one stands out."""
    k = np.arange(secs(t)) / R; y = np.zeros(len(k))
    for _ in range(n): y += np.sin(2 * np.pi * np.exp(rng.uniform(np.log(f[0]), np.log(f[1]))) * k + rng.random() * 6) * 10 ** (-3 * k / rng.uniform(*t60)) * rng.uniform(.3, 1)
    return norm(y)
def sub(f0, f1, t): k = np.arange(secs(t)) / R; f = f1 + (f0 - f1) * np.exp(-k * 14 / max(t, .2) * .6); return fade(np.sin(2 * np.pi * np.cumsum(f) / R) * np.exp(-3.2 * k / t), .002, t * .3)
def sweep(t, f0, f1, q=.7, peak=.45, x=None):
    """Air pulled past: noise through a band that moves f0 → f1, loudest at `peak`."""
    n = secs(t); x = noise(t) if x is None else x[:n]; n = len(x); y = np.zeros(n); B = 512; w = np.hanning(2 * B); X = np.pad(x, (B, 2 * B)); Y = np.zeros(n + 3 * B); f = np.fft.rfftfreq(2 * B, 1 / R) + 1
    for i in range(0, n + B, B):
        u = min(1, i / n); c = f0 * (f1 / f0) ** u if u < 1 else f1; g = np.exp(-.5 * (np.log2(f / c) / q) ** 2); s = X[i:i + 2 * B]; Y[i:i + 2 * B] += np.fft.irfft(np.fft.rfft(s * w) * g, 2 * B)
    y = Y[B:B + n]; u = np.linspace(0, 1, n); return norm(y * np.where(u < peak, (u / peak) ** 2.2, ((1 - u) / (1 - peak)) ** 1.6))
def arc(t, rate=90, bright=1.):
    """Current: ragged bursts of clicks, mains-less, each a needle of white noise."""
    y = np.zeros(secs(t)); u = 0
    while u < t - .01:
        m = secs(rng.uniform(.0006, .004)); k = np.arange(m); a = rng.uniform(.2, 1) ** 1.5; y[secs(u):secs(u) + m] += rng.standard_normal(m) * np.exp(-4 * k / m) * a; u += rng.exponential(1 / rate) * (3 if rng.random() < .08 else .8)
    return norm(hp(y, 900) + .5 * bright * hp(y, 5000))

# ---- space
def room(x, t60=.35, wet=.2, bright=7000, pre=.008, width=1.):
    """A small stereo space round a sound: two unlike tails, the high ones dying first."""
    n = secs(t60 * 1.1); s = x if x.ndim == 2 else np.stack([x, x], 1); out = np.zeros((len(s) + n + secs(pre), 2)); out[:len(s)] += s
    for c in (0, 1):
        h = rng.standard_normal(n) * decay(n, t60); h = .6 * lp(h, bright) + .4 * lp(h * decay(n, t60 * .6), bright * 1.8); h /= np.sqrt((h ** 2).sum()); w = sg.fftconvolve(s[:, c], h)
        out[secs(pre):secs(pre) + len(w), c] += w * wet
    m = out.mean(1, keepdims=True); out = m + (out - m) * width; return fade(out, 0, min(.12, t60 * .4))
def wide(x, ms=11, g=.5):
    """A mono bed made broad without going hollow in mono."""
    d = secs(ms / 1000); a = hp(np.concatenate([np.zeros(d), x])[:len(x)], 300) * g; return np.stack([x + a, x - a], 1)
def loop(x, t, blend=.6):
    n = secs(t); b = secs(blend); x = x[:n + b]; y = x[:n].copy(); k = np.linspace(0, np.pi / 2, b); k = k if x.ndim == 1 else k[:, None]
    y[:b] = x[:b] * np.sin(k) + x[n:n + b] * np.cos(k); return y

# ---- loudness
_K = (np.array([[1.53512485958697, -2.69169618940638, 1.19839281085285, 1, -1.69065929318241, .73248077421585], [1, -2, 1, 1, -1.99004745483398, .99007225036621]]))
def lufs(x):
    y = sg.sosfilt(_K, x, axis=0) ** 2; y = y.mean(1) if y.ndim == 2 else y; n = secs(.4); c = np.concatenate([[0], np.cumsum(np.pad(y, (0, n)))]); return -.691 + 10 * np.log10((c[n:] - c[:-n]).max() / n + 1e-12)
def limit(x, ceil=.93):
    """Rounds what stands over 70 % of full scale; never clips."""
    a = np.abs(x); k = .72; return np.where(a <= k, x, np.sign(x) * (k + (ceil - k) * np.tanh((a - k) / (ceil - k))))
def level(x, want):
    g = db(want - lufs(x)); g = min(g, 2.2 / (np.abs(x).max() + 1e-9)); return limit(x * g)
