"""The elements as one feels them: thunder that tears and rolls, ice, fire, water, wind, earth, light and void."""
from .dsp import *
from .hits import TAPS, PLATE, BODY, SNAPS, STONES, HEAVY, SWORDS, spl, SPL2, JUMP, stone_burst, ice_hit

ST = 'commons/Storm_thunderbolts.ogg'

# ---- storm
def tear(t, n=70):
    """The air ripping along a bolt a kilometre long: thousands of sharp arrivals, the nearest first."""
    k = secs(t); y = np.zeros(k + 400)
    for u in np.sort(rng.random(n) ** 2.1) * t:
        m = secs(rng.uniform(.0004, .004)); j = np.arange(m); w = np.sin(np.pi * j / m * 2) * (1 - j / m); a = rng.uniform(.25, 1) * (1 - u / t) ** .8; y[secs(u):secs(u) + m] += w * a * rng.choice([-1, 1])
    b = rng.standard_normal(k + 400) * np.exp(-np.arange(k + 400) / R * 9 / max(t, .2) * .6); return norm(norm(y) + .4 * hp(b, 1500) * env(y, 6) / (env(y, 6).max() + 1e-9))
CLAPS = [('thunder_castle', 2.35), ('thunder_castle', 4.14), (ST, 88.42), (ST, 67.93)]
ROARS = [('thunder_fox', 12.6, 3.4), (ST, 88.9, 3.4), ('thunder_long', 4.27, 3.4), ('thunder_roll', 2.0, 3.6)]
def thunder_crack(i):
    """A strike beside you: the snap, the tearing, the blow in the chest."""
    c = cut(CLAPS[i][0], CLAPS[i][1], 1.6, out=1.1); x = put((snap(tear(.34, 90), .5), 1), (whole('boom2', .9, rate=[1.15, 1, 1.25, .92][i]), .9, .012), (air(excite(c, .5, 1200), 1., 2600), 1, .006), (arc(.12, 260), .35), (sub(95, 34, .7), .7, .01))
    return room(balance(x, [-1, 0, -1, -2, -2, -2, -3, -5, -10], 12), 1., .2, 9000)
def thunder_roar(i):
    """What comes after: not a rumble far off but the sky roaring over your head."""
    p, a, t = ROARS[i]; b = take(p, a, t, i=.03, o=1.8); b = drive(b, 2.4); g = air(excite(b, .6, 700), 1.4, 1800); q = put((tear(1.6, 160) * np.linspace(1, .1, secs(1.6) + 400), .25, .02), (g, 1), (sub(48, 30, 2.4), .5))
    return room(balance(q, [0, 1, 0, -2, -4, -6, -8, -12, -20], 12), 1.6, .24, 5000)
def zap(i):
    """Current jumping a gap: white-hot, dry, over before you see it."""
    r = cut('sparks', [.18, 2.88, .18, 2.88][i], .3, rate=[1, .92, 1.2, 1.1][i]); x = put((snap(arc(.2, 240), .6), 1), (r, .7), (tear(.1, 30), .8), (whole('boom2', .3, rate=1.7), .5, .003), (sweep(.18, 9000, 1400, .8, .05), .3)); return room(balance(x, [-10, -5, -4, -4, -3, -1, 0, -1, -5], 10), .4, .18)
def static(i): b = take('arcs', [7, 16, 24][i], 1.1, i=.25, o=.3); return room(balance(put((b, .8), (arc(1.1, 70) * np.linspace(.2, 1, secs(1.1)), .8)), [-20, -14, -10, -6, -3, -1, 0, -1, -5], 10), .3, .12)

# ---- frost
def ice_spike(i):
    """Ice driven up out of the ground: it cracks, it grows, the points ring dull and thick."""
    x = put((ice_hit(i).mean(1), 1), (cracks(.4, 60, (900, 7000), 1.2), .5, .01), (cut(*HEAVY[i], .5, rate=.9), .6), (sweep(.3, 900, 5000, .9, .7), .35), (glass(.35, 24), .26, .02), (ice_hit((i + 1) % 4).mean(1), .5, .11), (grains(.8, 150, (3500, 12000), (.5, 4), 1), .24, .1)); return room(balance(x, [-6, -2, -2, -3, -3, -1, 0, -2, -7], 11), .7, .24)
def ice_break(i):
    p = ['oga-ice-shatter/IceShatters_0.x/IceShatters/LedasLuzta33.ogg', 'oga-ice-shatter/IceShatters_0.x/IceShatters/LedasLuzta4.ogg', 'oga-ice-shatter/IceShatters_0.x/IceShatters/LedasLuzta5.ogg'][i]
    x = put((snap(whole(p, 1.2, rate=.9), .6), 1), (ice_hit(i).mean(1), .9), (ice_hit(i + 1).mean(1), .6, .06), (cut(*BODY[i], .3, rate=.8), .7), (cracks(.5, 60, (1000, 8000)), .4, .02), (grains(1.1, 260, (3000, 12000), (.5, 4), 1.1), .32, .06)); return room(balance(x, [-6, -2, -3, -4, -3, -1, 0, -1, -6], 11), .7, .22)
def ice_grow(i): x = put((cracks(.9, 130, (1200, 8000), .8) * np.linspace(.3, 1, secs(.95)), .8), (take('oga-freeze-spell/freeze.wav', [.3, .8, .45][i], 1.0, i=.05, o=.5), .7), (glass(.6, 30, (2500, 10000), (.1, .4)), .16, .2)); return room(balance(x, [-22, -16, -10, -6, -3, -1, 0, -1, -5], 10), .5, .2)
def ice_crack(i): return room(balance(put((ice_hit(i).mean(1), 1), (cracks(.18, 24), .6)), [-12, -6, -4, -3, -2, -1, 0, -2, -7], 9), .35, .16)

# ---- solar
def flicker(x, lo=6, hi=22, d=.6): m = lp(hp(rng.standard_normal(len(x)), lo), hi); m = m / (np.abs(m).max() + 1e-9); return x * (1 + d * m)
def fire_whoosh(i):
    """Fire thrown: it catches, it flares past you, embers spit after it."""
    f = take('flamethrower', FT[i], .9, i=.03, o=.5); x = put((flicker(air(f, .6)), .9), (sweep(.7, 500, 2600, 1.2, .22), .7), (whole('oga-flare-ignition/ignition.flac', .8, nth=.5), .6), (cracks(.8, 40, (1500, 8000), 1), .22, .06), (sub(80, 45, .45), .4)); return room(balance(x, [-4, 0, 0, -1, -3, -4, -5, -7, -12], 10), .5, .14)
def fire_roar(i):
    f = take('flamethrower', FT[(i + 1) % 4], 2., i=.12, o=1.2); n = take('napalm', .25, 2.2, i=.02, o=1.4) if i % 2 == 0 else take('big_fire', 3, 2.2, i=.1, o=1.2); x = put((flicker(air(f, .7), 5, 16, .8), 1), (air(n, .6), .7), (cracks(2., 130, (900, 7000), 1), .3), (sub(60, 38, 1.4), .4)); return room(balance(x, [-2, 1, 0, -2, -4, -5, -6, -8, -13], 10), .8, .16)
def fire_loop(_): f = air(raw('fire_close')[secs(4):secs(12)], .6); y = put((norm(f), 1), (norm(raw('oga-fire-crackling/fire-1.wav')[:secs(6.8)]) if len(raw('oga-fire-crackling/fire-1.wav')) > secs(6.8) else cracks(6.8, 260, (900, 7500), 1), .5), t=7); return loop(wide(balance(y, [-8, -4, -3, -3, -3, -3, -4, -6, -10], 9)), 6)
def fire_blast(i):
    """An explosion made of fire: the punch, the ball rolling open, then it eats the air."""
    x = put((whole(['boom2', 'boom1', 'boom3'][i], 1.8), 1), (fire_roar(i).mean(1), .9, .03), (tear(.12, 30), .5), (sub(70, 28, 1.1), .8), (cracks(1.4, 90, (900, 7000), 1.2), .3, .08)); return room(balance(x, [1, 2, 0, -2, -4, -5, -6, -8, -14], 11), 1.2, .22)
FT = [2, 21, 30, 44]

# ---- tide
def splash(i): return room(balance(put((snap(spl(i * 3 + 1), .5), 1), (air(cut('splash2', SPL2[i], .7), .9, 6500), .7), (drops(.7, 60), .3, .05), (hp(grains(.8, 120, (3500, 11000), (.5, 2.5), 1), 3000), .18, .08)), [-9, -4, -3, -3, -3, -3, -4, -6, -11], 10), .45, .16)
def wave(i):
    """A body of water moving: it draws, it rises past, it foams."""
    b = take('big_waves', [4.2, 14.1, 17.2][i], 1.7, i=.35, o=.9); x = put((air(b, .9, 3000), 1), (sweep(1.4, 400, 3200, 1.3, .55), .8), (take('surf_close', [6, 14, 30][i], 1.7, i=.5, o=.7), .6), (drops(1.5, 110, (350, 3000), .9), .22, .1), (sub(62, 48, 1.3), .25)); return room(balance(x, [-5, -1, -1, -2, -3, -3, -4, -6, -10], 10), .5, .14)
def water_loop(_): b = take('rapids', 3, 7.5, i=0, o=0); return loop(wide(balance(put((air(b, .7, 3500), 1), (drops(7.4, 420, (350, 3200), 1), .3)), [-12, -7, -4, -2, -2, -3, -4, -7, -12], 9)), 6.4)

# ---- gale
def gust(i):
    g = take(['gusty', 'gusty2', 'tornado', 'gusty'][i], [2, 10, 8, 12][i], 1.7, i=.5, o=.8); x = put((air(g, 1, 2500), .7), (sweep(1.6, 300, 2600, 1.2, .4), 1), (sweep(1.4, 1500, 6500, .8, .45), .35, .05), (sweep(1.5, 60, 200, 1., .4), .5)); return room(balance(wide(x), [-6, -2, -1, -1, -2, -3, -5, -9, -16], 10), .4, .1)
def wind_loop(_): b = take('gusty2', 30, 8.2, i=0, o=0); return loop(balance(wide(put((air(b, 1, 2500), 1), (hp(sweep(8.2, 900, 1400, 1.6, .5), 200) * 0 + bp(rng.standard_normal(secs(8.2)), 500, 5000) * .05, 1))), [-8, -3, -1, -1, -2, -3, -5, -9, -16], 10), 7)
def rush(i): x = put((sweep([.6, .5, .7][i], 500, 4200, 1.1, .3), 1), (sweep(.42, 3000, 9000, .7, .3), .45, .02), (cut(['sword_whoosh_big', 'sword_whoosh2', 'sword_whoosh3'][i], [11.93, 14.47, 10.77][i], .4), .5, .03)); return room(balance(wide(x), [-9, -4, -2, -1, -1, -1, -3, -6, -12], 10), .3, .1)
def wind_slash(i):
    """A cut made of wind: the gush, a razor of air on top of it, and a second edge behind the first."""
    e = take('sword_whoosh3', [7.02, 10.62, 14.5, 18.7][i], .42, rate=1.25, i=.01, o=.2); w = take('swishes', [20.3, 21.2, 20.3, 21.2][i], .34, i=.01, o=.2)
    x = put((sweep(.3, 1200, 9500, .75, .16), 1), (air(e, 1, 4000), .9), (w, .4), (sweep(.55, 350, 2800, 1.1, .28), .9, .01), (sweep(.2, 5000, 13000, .6, .2), .5, .045), (sweep(.24, 2200, 8000, .7, .2), .5, .08)); return room(balance(wide(x, 9), [-12, -6, -3, -2, -1, 0, 0, -2, -7], 11), .4, .12)
def cyclone(_):
    """A column of wind you stand before: the roar, the turn of it going round, dust hissing in it."""
    t = 7.; n = secs(t); k = np.arange(n) / R; b = take('tornado', 6, t, i=0, o=0); s = take('stormy', .3, 6.9, i=0, o=0); s = np.pad(s, (0, max(0, n - len(s))))[:n]; turn = .5 + .5 * np.sin(2 * np.pi * k / .75)
    hiss = bp(rng.standard_normal(n), 2500, 11000); mid = bp(rng.standard_normal(n), 300, 1600); m = put((air(b, 1, 2000), .8), (norm(mid * (.35 + turn)), .6), (norm(hiss * (.3 + .9 * turn ** 2)), .3), (norm(bp(rng.standard_normal(n), 38, 170) * (.5 + .5 * turn)), .9), (grains(t - .1, 700, (1500, 8000), (1, 6), 1), .2), t=t)
    y = balance(m, [-3, 1, 0, -1, -2, -3, -5, -7, -12], 10); p = .35 * np.sin(2 * np.pi * k / 1.5); return loop(np.stack([y * (1 - p), y * (1 + p)], 1) + hp(wide(y), 400) * .3, 6)
def swish(i): x = put((take('sword_whoosh2', [2.4, 4.6, 8.8, 14.4, 17.17][i], .34, rate=1.15, i=.008, o=.18), 1), (sweep(.22, 1600, 7500, .8, .3), .55)); return room(balance(air(x, .6), [-16, -9, -5, -3, -1, 0, -1, -4, -9], 10), .18, .06)
def swish_heavy(i): x = put((take('sword_whoosh_big', [5.86, 11.85, 13.76, 15.6][i], .5, rate=.92, i=.02, o=.28), 1), (sweep(.45, 350, 2600, 1.1, .4), .8), (sweep(.3, 1800, 6000, .8, .4), .3, .05)); return room(balance(air(x, .6), [-8, -3, -1, 0, -1, -2, -4, -7, -13], 10), .25, .08)

# ---- light, arcane, void
def tones(t, fs, detune=.004, voices=5, vib=5.):
    k = np.arange(secs(t)) / R; y = np.zeros((len(k), 2))
    for f, g in fs:
        for v in range(voices): c = f * (1 + rng.uniform(-detune, detune)); s = np.sin(2 * np.pi * c * k + rng.random() * 6 + .6 * np.sin(2 * np.pi * vib * rng.uniform(.8, 1.2) * k + rng.random() * 6)); p = rng.uniform(.2, .8); y += np.stack([s * p, s * (1 - p)], 1) * g / voices
    return y
def zol_breath(i):
    """The light one, for the staff's own shots and the Solar Lance: a struck breath, then a chord of light forced through a point. No glide, no laser."""
    t = [.85, .8, .9][i]; n = secs(t); k = np.arange(n) / R; e = np.minimum(1, k / .012) * np.exp(-k * 5.2)
    root = [220, 233.1, 207.7][i]; core = tones(t, [(root, 1), (root * 1.5, .7), (root * 2, .8), (root * 3, .5), (root * 4.02, .35), (root * 6, .28), (root * 8.03, .2), (root * 12, .12)], .006) * e[:, None]; core = np.tanh(core * 1.6)
    rushing = wide(sweep(t, 6500, 1600, 1.3, .06) * (1 + .5 * np.sin(2 * np.pi * 31 * k)), 13); hit = whole('boom2', .7, rate=1.25)
    x = put((norm(core), .62), (rushing, .75), (snap(hit, 1), .8), (snap(tear(.06, 24), 1), .5), (sub(130, 44, .5), .7), (hp(grains(.7, 160, (4000, 13000), (.4, 3), 1.2), 3500), .22, .03)); return room(balance(x, [-3, 0, -1, -2, -2, -1, -2, -4, -9], 8), .9, .26, 10000)
def ray(t, hold, root, fall=3.4):
    """Light held open: a low soft chord and a steady rush of air, quite even. Nothing in it beats, rings or crackles."""
    n = secs(t); k = np.arange(n) / R; e = np.minimum(1, k / .03) * np.where(k < hold, 1 - .15 * k / hold, .85 * np.exp(-(k - hold) * fall))
    chord = norm(tones(t, [(root / 2, .8), (root, 1), (root * 1.5, .6), (root * 2, .45), (root * 3, .18)], .002, 3, .7) * e[:, None])
    air_ = lp(bp(rng.standard_normal(n), 220, 5200), 3600) * e; return put((chord, .6), (norm(wide(air_, 13)), .6))
def zol(i):
    """A line of killing magic: one deep soft blow, and the beam rushing out of it. No glide, no laser, no crackle."""
    t = [1.1, 1.05, 1.15][i]; root = [220, 233.1, 207.7][i]
    x = put((ray(t, .16, root, 5.5), .75), (wide(sweep(t, 5200, 700, 1.3, .1)), .8), (lp(whole('boom2', .9, rate=1.05), 2600), .95), (lp(whole('boom1', 1., rate=1.05), 1500), .8, .004), (sub(120, 34, .85), 1.)); return room(balance(x, [2, 3, 0, -2, -3, -3, -5, -8, -14], 8), .9, .24, 7000)
def zol_big(i):
    """The tap's own blow, and the beam held open after it."""
    root = [220, 233.1][i]; x = put((zol(i), 1.), (ray(2.5, 1.05, root), .85), (lp(whole('boom1', 1.8, rate=.9), 1500), .8), (sub(112, 31, 1.6), 1.)); return room(balance(x, [2, 3, 0, -2, -3, -3, -5, -8, -14], 7), 1.4, .26, 7000)
def zol_draw(_):
    """Before the Grand Circle: air and light drawn in, louder and brighter, and cut off. The beat of silence after it belongs to it."""
    t = 1.08; n = secs(t); u = np.linspace(0, 1, n); w = wide(sweep(t, 160, 4200, 1.1, .97)); c = tones(t, [(110, 1), (165, .7), (220, .7), (330, .4)], .002, 3, .7) * (u ** 2)[:, None]
    x = put((w, .9), (norm(c), .5), (np.sin(2 * np.pi * np.cumsum(34 + 40 * u ** 2) / R) * u ** 2, .6), t=t); return room(fade(balance(x, [0, 1, 0, -1, -2, -3, -5, -8, -14], 7), .05, .03), .12, .08)
def zol_grand(_):
    """The Grand Circle let go: the tap's blow, enormous. The floor drops out, and one great ray of light pours out of it and closes."""
    x = put((zol(0), .7), (ray(3.6, 1.6, 146.8, 3.), .9), (ray(3.6, 1.6, 73.4, 3.), .6), (lp(whole('boom1', 2.8, rate=.7), 1200), 1.1), (lp(whole('boom3', 2.8, rate=.75), 900), .9, .015), (wide(sweep(2.6, 4200, 260, 1.4, .1)), .7), (sub(96, 24, 3.), 1.4)); return room(balance(x, [4, 4, 0, -2, -4, -4, -6, -9, -16], 8), 2.2, .3, 5500)
def zol_hit(i): x = put((whole(['boom2', 'boom1', 'boom2'][i], .8, rate=[1.1, 1.25, .95][i]), 1), (sweep(.4, 7000, 900, 1.1, .04), .6), (zol_breath(i)[:secs(.35)] * np.linspace(1, 0, secs(.35))[:, None], .4), (grains(.6, 140, (1500, 9000), (1, 5)), .3, .02), (cut(*BODY[i], .3, rate=.8), .7)); return room(balance(x, [-2, 1, 0, -2, -3, -3, -4, -6, -11], 9), .8, .2)
def purple_draw(_):
    """Everything drawn in: air, light, the pitch of the room itself."""
    t = .72 if not isinstance(_, float) else _; n = secs(t); k = np.arange(n) / R; u = k / t; r = whole('boom1', 2.)[::-1]; r = np.pad(r, (max(0, n - len(r)), 0))[-n:]; f = 34 + 70 * u ** 2; hum = np.sin(2 * np.pi * np.cumsum(f) / R) * u ** 1.5; growl = np.tanh(3 * np.sin(2 * np.pi * np.cumsum(f * 2.01) / R)) * u ** 2
    x = put((r, .8), (sweep(t, 180, 7500, 1., .93), .8), (hum, .8), (lp(growl, 1800), .35), (arc(t, 60) * u ** 2, .35), (tones(t, [(73.4, 1), (77.8, .9), (110, .6), (155.6, .4)], .01).mean(1) * u ** 1.3, .5)); return room(fade(balance(x, [1, 2, 0, -2, -3, -4, -5, -7, -12], 8), .05, .015), .3, .1)
def purple_blast(_):
    """And let go: the floor drops out, a wall of sound goes over you and keeps going."""
    t = 3.4; n = secs(t); k = np.arange(n) / R; roll = air(drive(take('boom4', .2, 3.2, i=.001, o=1.8), 2), 1, 2500); tornado = air(take('tornado', 9, t, i=.02, o=2.2), 1, 2200); g = np.tanh(4 * np.sin(2 * np.pi * np.cumsum(38 + 60 * np.exp(-k * 2.5)) / R)) * np.exp(-k * 1.3)
    x = put((snap(tear(.3, 110), 1), .9), (whole('boom1', 2.6, rate=.8), 1.1), (whole('boom3', 2.6, rate=.9), .8, .04), (roll, .8, .02), (tornado, .7), (sub(92, 24, 2.8), 1.2), (lp(g, 2600), .45), (sweep(1.4, 9000, 400, 1.3, .03), .6), (grains(2.8, 500, (600, 8000), (1, 9), 1.2), .3, .1)); return room(balance(x, [3, 3, 0, -2, -3, -4, -5, -7, -12], 9), 2.4, .3, 6500)
def blast(i): x = put((whole(['boom1', 'boom3', 'boom2'][i], 2.), 1), (tear(.1, 26), .5), (sub(78, 28, 1.2), .8), (grains(1.2, 120, (800, 7000), (1, 7)), .25, .05)); return room(balance(x, [1, 2, 0, -1, -3, -3, -4, -7, -13], 12), 1.2, .22)
def void_in(i): return purple_draw([1.3, 1.][i])

def light_bloom(i):
    """Light opening: a warm chord with air in it, brightness drifting up off it like dust in the sun."""
    t = 1.8; n = secs(t); k = np.arange(n) / R; e = np.minimum(1, k / .18) * np.exp(-k * 1.7); r = [146.8, 164.8][i]
    c = tones(t, [(r, 1), (r * 1.5, .8), (r * 2, .8), (r * 2.52, .5), (r * 3, .5), (r * 4, .35), (r * 6, .22), (r * 8, .14)], .004, 6, 4) * e[:, None]
    x = put((norm(c), .8), (wide(sweep(t, 1500, 9000, 1.1, .3)), .5), (hp(grains(1.5, 260, (4500, 13000), (1, 7), .8), 4000), .3, .1)); return room(balance(x, [-14, -6, -2, -1, -2, -3, -4, -6, -10], 9), 1.4, .3, 11000)

# ---- earth
def earth_tear(i):
    """Ground coming up: roots and stone parting, a groan under it, clods landing."""
    t = 1.5; x = put((take('slide', [3.4, 9.7, 13.4][i], t, i=.05, o=.7), .7), (cut('quarry', 2.01, 1.2, rate=[1, .9, 1.1][i]), .8), (cut(*STONES[i], .7, rate=.7), 1), (cut(*HEAVY[i + 1], .6, rate=.7), .8, .14), (cracks(.9, 70, (400, 4500), 1), .35), (sub(58, 40, 1.2), .7), (grains(1.3, 260, (700, 6500), (1, 9), .9), .34, .1)); return room(balance(x, [-1, 1, 0, -1, -2, -3, -5, -8, -15], 10), .7, .18)

ELEMENTS = {
    'light_bloom': (-19, 2, light_bloom),
    'thunder_crack': (-12, 4, thunder_crack), 'thunder_roll': (-14, 4, thunder_roar), 'zap': (-17, 4, zap), 'spark': (-22, 3, static),
    'ice_spike': (-16, 4, ice_spike), 'ice_shatter': (-16, 3, ice_break), 'ice_freeze': (-20, 3, ice_grow), 'ice_crack': (-18, 4, ice_crack),
    'fire_whoosh': (-17, 4, fire_whoosh), 'fire_roar': (-15, 3, fire_roar), 'fire_loop': (-22, 1, fire_loop), 'fire_blast': (-13, 3, fire_blast),
    'splash': (-17, 4, splash), 'wave': (-17, 3, wave), 'water_loop': (-22, 1, water_loop),
    'wind_gust': (-18, 4, gust), 'wind_rush': (-17, 3, rush), 'wind_loop': (-22, 1, wind_loop), 'wind_slash': (-16, 4, wind_slash), 'cyclone_loop': (-18, 1, cyclone), 'swish': (-19, 5, swish), 'swish_heavy': (-17, 4, swish_heavy),
    'zol_breath': (-15, 3, zol_breath), 'zol': (-15, 3, zol), 'zol_big': (-12, 2, zol_big), 'zol_grand': (-10, 1, zol_grand), 'zol_draw': (-18, 1, zol_draw), 'zol_hit': (-15, 3, zol_hit), 'purple_draw': (-15, 1, purple_draw), 'purple_blast': (-10, 1, purple_blast), 'blast': (-13, 3, blast), 'void_in': (-18, 2, void_in),
    'earth_tear': (-15, 3, earth_tear),
}

# ---- the Hollow Warden (#152)
def throat(t, f0, f1, i, rough=.55):
    """A throat the size of a man: torn cords, a chest under them, breath through teeth."""
    n = secs(t); k = np.arange(n) / R; u = k / t
    f = f1 + (f0 - f1) * np.sin(np.pi * np.clip(u * 1.15, 0, 1)) ** .7; f = f * (1 + .05 * lp(rng.standard_normal(n), 9) / .02 * .02 + .035 * np.sin(2 * np.pi * (23 + 3 * i) * k))
    ph = 2 * np.pi * np.cumsum(f) / R; cord = sum(np.sin(ph * h + rng.uniform(0, 6)) / h ** .8 for h in range(1, 26)); cord = cord + .8 * sum(np.sin(ph * h / 2) / h for h in range(1, 14, 2))
    flutter = 1 - rough * (.5 + .5 * np.sign(np.sin(ph * .5 + 1.5 * np.sin(2 * np.pi * 7 * k)))) * lp(np.abs(rng.standard_normal(n)), 60) / .8
    src = drive(cord * flutter, 3.2) + .5 * noise(t) * np.clip(flutter, 0, 1)
    o = .35 + .65 * np.sin(np.pi * np.clip(u * 1.1, 0, 1)); y = 0
    for a, w, g in ((240, 90, 1), (430, 130, .9), (820, 200, .75), (1500, 380, .5), (2700, 700, .34), (4300, 1300, .18)): y = y + bp(src, max(40, a - w), a + w) * g * (o if a > 500 else 1)
    return fade(norm(y) * np.minimum(1, u * 9) * np.clip((1 - u) * 3.2, 0, 1) ** .8, .02, .3)
def warden_roar(i):
    t = [3.1, 2.7][i]; v = throat(t, [92, 78][i], [44, 40][i], i); w = speed(v, .74)
    return room(balance(put((v, 1), (w, .9), (take('flamethrower', FT[i], 2.4, i=.3, o=1.2), .35, .15), (sub(62, 30, t * .8), .7)), [1, 2, 0, -1, -2, -3, -5, -9, -16], 10), 2.6, .3)
def warden_growl(i):
    t = [1.9, 1.5, 2.2][i]; return room(balance(put((throat(t, [52, 60, 47][i], [36, 40, 34][i], i, .8), 1), (sub(48, 34, t), .5)), [1, 2, 0, -2, -4, -6, -9, -13, -20], 9), 1.6, .24)
def warden_swing(i):
    """Eight metres of iron through the air: it moans before it comes, tears past, and drags the wind after it."""
    s = [.86, .78, .94][i]; x = put((speed(take('sword_whoosh_big', [5.86, 11.85, 13.76][i], .5, i=.05, o=.25), .5), 1), (sweep(1.05 * s, 90, 950, 1.3, .46), 1), (sweep(.8 * s, 500, 3800, 1., .5), .6, .1), (sweep(1.1 * s, 45, 130, .8, .5), .9), (take(['gusty', 'gusty2', 'tornado'][i], [2, 10, 8][i], 1.5, i=.45, o=.8), .5), (throat(.9, 58, 40, i, .9), .2), (fire_whoosh(i).mean(1), .42, .3 * s))
    return room(balance(wide(air(x, .5, 3000)), [1, 1, 0, -1, -1, -2, -4, -8, -15], 10), .9, .18)
def warden_slam(i):
    x = put((blast(i).mean(1), 1), (earth_tear(i).mean(1), .8, .02), (cut(*HEAVY[i + 1], .8, rate=.55), 1), (cut('sword_taps', TAPS[i], .4, rate=.6), .4), (sub(66, 24, 1.8), 1), (cracks(1.6, 120, (300, 4200), 1.1), .4, .1)); return room(balance(x, [2, 3, 1, -1, -3, -4, -6, -9, -15], 11), 1.8, .24)
def warden_step(i): return room(balance(put((cut(*HEAVY[i], .5, rate=.6), 1), (sub(58, 30, .5), 1), (cut(*STONES[i], .4, rate=.7), .5), (cut(*PLATE[i], .3, rate=.6), .3, .03), (cracks(.4, 20, (400, 3000), 1.4), .2, .03)), [2, 2, 0, -2, -4, -5, -7, -10, -16], 9), .8, .18)
def warden_draw(_):
    """The sword comes out of the stones."""
    a = speed(take('slide', 3.4, 2.4, i=.1, o=.6), .7); x = put((a, 1), (speed(take('slide', 9.7, 1.8, i=.2, o=.5), .5), .8, .2), (cut('sword_taps', TAPS[1], .5, rate=.45), .7, 2.3), (sweep(2.6, 180, 1100, 2.4, .85), .35), (cracks(2.4, 160, (400, 4500), .8), .3), (sub(50, 40, 2.4), .5)); return room(balance(x, [-2, 0, 0, 0, -1, -2, -4, -7, -13], 9), 1.6, .24)

ELEMENTS.update({'warden_roar': (-10, 2, warden_roar), 'warden_growl': (-17, 3, warden_growl), 'warden_swing': (-12, 3, warden_swing), 'warden_slam': (-10, 3, warden_slam), 'warden_step': (-17, 3, warden_step), 'warden_draw': (-14, 1, warden_draw)})
