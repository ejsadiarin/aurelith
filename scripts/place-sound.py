"""How the places of scripts/place-reel.ts differ: loudness, brightness, key, attacks. python3 scripts/place-sound.py [form]"""
import sys, wave
import numpy as np
N = 'C C# D Eb E F F# G Ab A Bb B'.split(); form = sys.argv[1] if len(sys.argv) > 1 else '0'; rows = {}
for id in 'skyfall sakura hearth glowcap aurora cloudsea'.split():
    w = wave.open(f'.shots/sound/{id}-{form}.wav'); R = w.getframerate(); x = np.frombuffer(w.readframes(w.getnframes()), np.int16).reshape(-1, 2).mean(1) / 32768
    n = 8192; F = np.abs(np.array([np.fft.rfft(x[i:i + n] * np.hanning(n)) for i in range(0, len(x) - n, n // 4)])); f = np.fft.rfftfreq(n, 1 / R)
    p = (F ** 2).mean(0); cent = np.exp((np.log(f[4:]) * p[4:]).sum() / p[4:].sum()); 
    L = 1 << 16; G = np.array([np.abs(np.fft.rfft(x[i:i + L] * np.hanning(L))) for i in range(0, len(x) - L, L // 2)]).mean(0); g = np.fft.rfftfreq(L, 1 / R)
    m = 12 * np.log2(np.maximum(g, 1) / 440) + 69; top = (G[1:-1] > G[:-2]) & (G[1:-1] > G[2:]); ix = np.where(top)[0] + 1; ix = ix[(g[ix] > 90) & (g[ix] < 900)]; ix = ix[np.argsort(-G[ix])[:60]]
    ch = np.bincount(np.round(m[ix]).astype(int) % 12, G[ix], 12); out = np.average(m[ix] - np.round(m[ix]), weights=G[ix]) * 100; flux = np.maximum(0, np.diff(np.log(F[:, :1500] + 1e-3), axis=0)).mean(1); on = (flux > flux.mean() + 1.2 * flux.std()).sum() / (len(x) / R)
    bands = [p[(f >= a) & (f < b)].sum() for a, b in ((60, 250), (250, 1000), (1000, 4000), (4000, 12000))]; bands = 10 * np.log10(np.array(bands) / sum(bands) + 1e-9); rows[id] = np.r_[ch / np.linalg.norm(ch)]
    print(f'{id:9} rms {20*np.log10(np.sqrt((x**2).mean())):6.1f} dB  peak {20*np.log10(np.abs(x).max()):6.1f}  centre {cent:5.0f} Hz  bands {np.round(bands).astype(int)}  notes {" ".join(N[i] for i in np.argsort(-ch)[:7])}  onsets {on:.1f}/s  tuning {out:+.0f} ct')
ids = list(rows); print('most alike in notes:', max(((float(rows[a] @ rows[b]), a, b) for i, a in enumerate(ids) for b in ids[i + 1:])))
