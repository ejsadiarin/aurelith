"""The Hollow Warden's body, its sword in the stones, and the sky over its Court (#152)."""
from .dsp import *
from .hits import TAPS, PLATE, SNAPS, STONES, HEAVY, SWORDS
from .elements import throat, tear, fire_whoosh, FT, ST, CLAPS

BN = 'commons/Bones_breaking_wood_fire_ice_crackling.ogg'
BONES = [2.58, 8.23, 10.29, 13.04, 19.73, 21.57, 24.52, 25.96, 28.18]
ARMOR = [1.66, 4.65, 7.87, 10.66, 13.55, 21.25, 24.11, 26.20, 29.41, 32.77, 35.99]
SCRAPE = [.68, 3.17, 5.90, 8.61, 11.01, 13.39, 15.80]

def knock(i, size=1.):
    """One joint going over: the crack, and the hollow of a bone as long as a man under it."""
    n = secs(.16 * size); k = np.arange(n) / R; f = rng.uniform(210, 420) / size
    body = sum(np.sin(2 * np.pi * f * h * k + rng.random() * 6) * np.exp(-k * d / size) * g for h, d, g in ((1, 38, 1), (2.32, 62, .7), (4.1, 95, .45), (6.7, 150, .3)))
    return put((snap(cut(BN, BONES[i % 9], .13 * size, rate=.72 / size ** .5), 1), 1), (norm(body), .7), (cut(*SNAPS[i % 5], .1, rate=.7), .45, .001))
def warden_bones(i):
    """A row of them, never even: two or three, a wait, the big one last."""
    at = [[0, .07, .19, .46, .52], [0, .16, .22, .3, .61], [0, .05, .33, .4, .72], [0, .24, .29, .56]][i]
    x = put(*[(knock(i * 3 + j, rng.uniform(.8, 1.25) if j < len(at) - 1 else 1.7), rng.uniform(.4, .8) if j < len(at) - 1 else 1, a) for j, a in enumerate(at)], (cracks(.7, 26, (700, 5000), 1), .16))
    return room(balance(x, [-14, -5, -1, 0, -1, -2, -4, -7, -13], 9), 1.1, .24)
def warden_armour(i):
    """Old plate the size of doors, shifting: it settles, one piece on the next, and the straps take it."""
    a = [(cut('armor', ARMOR[(i * 3 + j) % 11], .5, rate=rng.uniform(.55, .7)), g, t) for j, (g, t) in enumerate(((1, 0), (.7, rng.uniform(.13, .2)), (.5, rng.uniform(.3, .42))))]
    x = put(*a, (cut(*PLATE[i], .5, rate=.5), .5, .04), (cut(*PLATE[(i + 2) % 6], .4, rate=.62), .35, .26), (hp(cut('sword_taps', TAPS[i], .3, rate=.85), 1800), .4, .01), (hp(cut('metal_misc', [.09, 4.26, 13.69, 18.63][i], .3, rate=.8), 2200), .3, .2), (cracks(.5, 14, (500, 2600), 1), .14, .05), (sub(70, 44, .4), .35))
    return room(balance(air(excite(x, .3), .7), [-6, -1, 0, -1, -1, -1, -2, -5, -11], 11), .9, .2)
def warden_breath(i):
    """Air drawn through a dead throat and a helm, and let go."""
    t = [2.3, 1.9, 2.6][i]; n = secs(t); u = np.linspace(0, 1, n); src = noise(t); y = 0
    for a, w, g in ((180, 80, 1), (420, 160, 1), (980, 260, .6), (2300, 700, .35), (4600, 1500, .16)): y = y + bp(src, a - w, a + w) * g / (w ** .5)
    e = np.exp(-.5 * ((u - .24) / .11) ** 2) * .7 + np.exp(-.5 * ((u - .62) / .15) ** 2); e = e * (1 + .35 * np.sin(2 * np.pi * (19 + 2 * i) * u * t))
    g = throat(t, [46, 52, 42][i], [34, 36, 32][i], i, .95) * np.exp(-.5 * ((u - .64) / .15) ** 2)
    return room(balance(put((norm(y * e), 1), (g, .55), (sub(42, 34, t), .2)), [-3, 1, 0, -1, -2, -4, -6, -9, -14], 9), 1.8, .3)
def warden_effort(i):
    """The blow leaves its throat before it leaves its arm."""
    t = [.8, .95, .7, 1.1][i]; v = throat(t, [98, 84, 112, 76][i], [50, 44, 56, 42][i], i, .6); w = speed(v, .8)
    return room(balance(put((v, 1), (w, .8), (take('flamethrower', FT[i], t, i=.1, o=.4), .25), (sub(66, 36, t), .5)), [0, 2, 0, -1, -2, -3, -5, -8, -15], 10), 1.4, .24)
def warden_wake(_):
    """Two coals catch in an empty helm. One heavy beat, as if something large had remembered that it lives."""
    beat = put((sub(74, 34, .5), 1), (lp(whole('boom1', 1., rate=.75), 420), .9), (sub(66, 32, .5), .7, .34), (lp(whole('boom2', .8, rate=.7), 380), .5, .34))
    flare = take('torch_wave', 6.1, 1.3, rate=.8, i=.05, o=.9)
    x = put((beat, 1), (air(flare, .8, 2500), .7, .02), (fire_whoosh(1).mean(1), .6, .05), (cracks(1.6, 70, (900, 7000), 1.2), .28, .1), (knock(2, 1.3), .4, .5))
    return room(balance(x, [2, 2, 0, -2, -3, -4, -5, -7, -12], 9), 2.2, .28)
def warden_strain(_):
    """It gets up: a groan that climbs with the weight, stone taking the load, straps, plates, the spine going straight one joint at a time."""
    t = 3.6; n = secs(t); u = np.linspace(0, 1, n); v = throat(t, 70, 38, 1, .75) * (.35 + .65 * np.sin(np.pi * np.clip(u * 1.05, 0, 1)) ** .8)
    groan = take('slide_small', 6, t, rate=.6, i=.4, o=1.2); creak_ = take('slide', 9.7, 2.6, rate=.55, i=.5, o=1.)
    x = put((v, 1), (groan, .4), (creak_, .5, .2), (cut('armor', ARMOR[4], .5, rate=.55), .7, .25), (cut('armor', ARMOR[8], .5, rate=.6), .6, 1.35), (cut(*PLATE[2], .5, rate=.5), .4, 1.9), *[(knock(j, rng.uniform(.9, 1.5)), rng.uniform(.35, .7), a) for j, a in enumerate((.7, 1.62, 1.75, 2.15, 2.24, 2.4, 2.85))], (sub(46, 36, t), .4))
    return room(balance(x, [0, 1, 0, -1, -2, -3, -4, -7, -13], 9), 1.8, .24)
FREED = 1.75
def warden_draw(_):
    """Eight metres of iron pulled out of the floor it was driven into: it will not come, it comes, it is free at 1.75 s and rings."""
    n = secs(FREED + .05); u = np.linspace(0, 1, n); jolt = .35 + .65 * np.clip(norm(np.abs(lp(rng.standard_normal(n), 7))) * 1.5, 0, 1)
    def drag(k, r): return take('metal_scrape', SCRAPE[k] + .03, 1.05 * r if r < 1 else 1.05, rate=r, i=.05, o=.2)
    iron = put((drag(0, .42), .7), (drag(2, .5), .9, .55), (drag(4, .62), 1, .95), t=FREED + .05)[:n] * (u ** 1.3)
    stone = put((take('slide', 3.4, 1.9, rate=.75, i=.1, o=.1), 1), t=FREED + .05)[:n] * jolt * (.4 + .6 * u)
    rk = np.arange(secs(2.6)) / R; ring = sum(np.sin(2 * np.pi * f * rk + rng.random() * 6) * 10 ** (-3 * rk / d) * g for f, d, g in ((118, 2.2, .9), (271, 1.9, .8), (433, 1.6, .6), (742, 1.2, .42), (1187, .9, .3), (1731, .6, .2), (2590, .4, .13)))
    x = put((iron, .8), (stone, 1), (grains(FREED, 420, (600, 6000), (1, 8), .7), .3), (sub(48, 40, FREED), .5),
            (snap(cut('anvil', 8.77, .7, rate=.42), .8), .9, FREED), (cut('sword_big', 23.42, .9, rate=.5), .9, FREED), (norm(ring), .42, FREED), (take('sword_slides', 17., .7, rate=.55, i=.01, o=.4), .6, FREED - .12), (cut(*HEAVY[1], .7, rate=.6), .7, FREED + .02), (cracks(.9, 90, (400, 4500), 1.4), .35, FREED + .02), (sub(80, 30, .9), .6, FREED))
    return room(balance(air(x, .8), [-1, 1, 0, 0, -1, -1, -1, -4, -10], 11), 2., .25, 9000)
def warden_lift(_):
    """The sword goes from the floor to the sky: slow, enormous, faster, and stops. 1.3 s to the top."""
    x = put((sweep(1.75, 70, 620, 1.3, .7), 1), (sweep(1.6, 320, 3400, 1.1, .74), .7, .06), (sweep(1.5, 38, 105, .8, .72), .9), (speed(take('sword_whoosh_big', 11.85, .55, i=.05, o=.3), .42), .8, .3), (take('gusty', 2, 2.1, i=.8, o=.8), .5), (fire_whoosh(0).mean(1), .5, .7), (cut('armor', ARMOR[2], .5, rate=.6), .3, .1))
    return room(balance(wide(air(x, .5, 3000)), [1, 1, 0, -1, -1, -2, -4, -8, -14], 10), 1.4, .22)
def warden_drag(i):
    """The point trails over the flagstones behind it."""
    x = put((take('metal_scrape', SCRAPE[i * 2] + .1, .75, rate=.55, i=.08, o=.35), 1), (take('slide', [3.4, 9.7, 13.4][i], .8, rate=.8, i=.05, o=.4), .7), (grains(.8, 160, (2500, 10000), (1, 5), .8), .3))
    return room(balance(air(x, .8), [-9, -4, -1, 0, -1, -1, -2, -5, -11], 11), .8, .2)
def warden_fall(_):
    """It goes to its knees: iron, stone, and the last of its breath."""
    x = put((cut(*HEAVY[2], .9, rate=.5), 1, .9), (sub(64, 24, 1.8), 1, .9), *[(cut('armor', ARMOR[j], .5, rate=.55), .7, a) for j, a in ((0, .3), (3, .92), (6, 1.1), (9, 1.55))], (cut('sword_big', 5.07, .9, rate=.45), .7, 1.0), (throat(3.4, 74, 32, 2, .85), .9), (warden_breath(2).mean(1), .7, 2.), *[(knock(j, 1.3), .5, a) for j, a in enumerate((.5, 1.3, 1.42, 1.9, 2.7))], (cracks(2, 90, (400, 4500), 1.2), .25, .95))
    return room(balance(x, [1, 1, 0, -1, -2, -3, -5, -8, -14], 9), 2.4, .28)
def court_air(_):
    """The Court before anything moves: wind over dead stone, a low note you feel rather than hear, grit."""
    t = 15.; n = secs(t); k = np.arange(n) / R; h = take('commons/Howling_wind.ogg', 30, t, rate=.8, i=1.2, o=4.); g = take('gusty2', 24, t, i=1.2, o=4.)
    low = sum(np.sin(2 * np.pi * f * k + 2 * np.sin(2 * np.pi * r * k)) * a for f, r, a in ((36.7, .07, 1), (38.9, .11, .7), (55, .05, .5), (73.4, .09, .22)))
    x = put((air(g, .8, 2500), 1), (h, .5), (fade(norm(low), 2, 4), .55), (grains(t - .1, 420, (1800, 8000), (1, 5), 1), .1), t=t)
    return balance(wide(x, 13), [-1, 0, 0, -1, -2, -3, -5, -8, -14], 8)
HIT = 1.5
def sky_turn(_):
    """The colour goes out of the world: everything is drawn in and up for 1.5 s, and then the whole sky comes down and stays."""
    a = secs(HIT); back = lp(whole('boom1', 2.2, rate=.8), 2200)[::-1]; back = np.pad(back, (max(0, a - len(back)), 0))[-a:]; roll = drive(take(ST, 88.9, 4.2, i=.01, o=3.), 2)
    k = np.arange(secs(5.2)) / R; dread = sum(np.sin(2 * np.pi * f * k * (1 - .012 * k / 5)) * g for f, g in ((36.7, 1), (55, .7), (58.3, .5), (77.8, .3), (110, .16), (116.5, .13))) * np.minimum(1, k / .05) * np.exp(-k * .7)
    x = put((back, .9), (sweep(HIT, 120, 5200, 1.1, .97), .9), (sweep(HIT, 40, 190, .8, .97), 1), (snap(tear(.4, 120), .8), .9, HIT), (whole('boom3', 3.2, rate=.7), 1.2, HIT), (air(roll, .8, 2200), .8, HIT + .02), (sub(88, 22, 3.6), 1.3, HIT), (norm(dread), .55, HIT), (take('tornado', 9, 4.4, i=.05, o=3.4), .6, HIT))
    return room(balance(wide(x), [2, 3, 0, -2, -3, -3, -4, -7, -12], 9), 2.6, .26, 7000)
def thunder_far(i):
    """A strike beyond the broken columns: the crack reaches you thin, then the ground of the sky moves for seconds."""
    p, a, t = [('thunder_long', 4.2, 5.4), (ST, 52.9, 4.8), ('thunder_castle', 4.1, 5.)][i]; b = air(drive(take(p, a, t, i=.004, o=3.), 1.8), .8, 1600); c = cut(CLAPS[i][0], CLAPS[i][1], 1.2, out=.9)
    return room(balance(wide(put((b, 1), (c, .55), (tear(.7, 60), .22), (sub(52, 30, 2.6), .4))), [1, 2, 0, -2, -4, -5, -7, -11, -18], 9), 2.4, .3, 5000)

WARDEN = {
    'warden_bones': (-19, 4, warden_bones), 'warden_armour': (-18, 4, warden_armour), 'warden_breath': (-20, 3, warden_breath), 'warden_effort': (-15, 4, warden_effort),
    'warden_wake': (-14, 1, warden_wake), 'warden_strain': (-15, 1, warden_strain), 'warden_draw': (-12, 1, warden_draw), 'warden_lift': (-13, 1, warden_lift), 'warden_drag': (-20, 3, warden_drag),
    'warden_fall': (-12, 1, warden_fall), 'court_air': (-22, 1, court_air), 'sky_turn': (-10, 1, sky_turn), 'thunder_far': (-15, 3, thunder_far),
}
WIDE = {'warden_wake', 'warden_strain', 'warden_draw', 'warden_lift', 'warden_fall', 'court_air', 'sky_turn', 'thunder_far', 'warden_breath'}
