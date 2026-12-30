"""The white dragon of Caldrath (#265): its breath, its wings, its weight on stone, its one call. Recordings throughout: reeds, organ pipe
and creatures for the voice, fire and wind for the air, leather and cloth for the wings, quarry stone for the claws."""
from .dsp import *
from .hits import STONES, TOOLS, HEAVY
from .elements import FT

RPG = 'oga-80rpg/80-CC0-RPG-SFX_0.x/'
GEAR = 'oga-fantasy-weapons/weapons-apparel.x/sfx/'
VC = 'vcsl/'

def glide(path, at, pitch):
    """A recording played with a pitch that moves: one rate for every sample of the result."""
    x = raw(path); p = secs(at) + np.cumsum(pitch); p = np.where(p < len(x) - 2, p, len(x) - 2); return np.interp(p, np.arange(len(x)), x)
def chest(x, form, open_=1., past=.12):
    """Through a body: a resonance for each room of it, over what goes past them."""
    return past * x + sum((-1) ** j * bp(x, max(24, f - w), f + w) * g * (open_ if f > 500 else 1) for j, (f, w, g) in enumerate(form))
def swell(t, peak, a=1.6, b=1.5): u = np.linspace(0, 1, secs(t)); return np.where(u < peak, (u / peak) ** a, ((1 - u) / (1 - peak)) ** b)

BIG = ((58, 26, 1.1), (118, 40, 1), (235, 70, .8), (520, 150, .55), (1150, 330, .42), (2500, 800, .32), (5200, 2000, .22))
def dragon_in(i):
    """Air drawn in through nostrils as wide as a hand, down four metres of neck."""
    t = [2.3, 2.6][i]; n = secs(t); e = swell(t, .62, 1.3, 1.1)
    w = norm(take('gusty2', [30, 41][i], t, i=.2, o=.3)); f = norm(take('flamethrower', FT[i + 1], t, rate=.8, i=.2, o=.3)); u = np.linspace(0, 1, n)
    x = norm(chest(w[:n] + .6 * f[:n] + .3 * norm(noise(t)), BIG, .5 + .8 * u)) * e
    nose = bp(noise(t), 1700, 7500) * e * (.7 + .3 * u); return room(balance(put((x, 1), (norm(nose), .3)), [-9, -4, -2, -1, -1, -2, -4, -7, -12], 9), .9, .18)
def dragon_out(i):
    """And let go again, slowly: a warm wind with the chest under it and a soft flutter of the throat."""
    t = [3.4, 3.8, 3.1][i]; n = secs(t); u = np.linspace(0, 1, n); e = swell(t, .16, .8, 1.7)
    f = norm(take('flamethrower', FT[i], t, rate=.62, i=.05, o=.5))[:n]; w = norm(take('gusty', [2, 6, 11][i], t, rate=.8, i=.1, o=.5))[:n]
    flutter = 1 + .3 * np.sin(2 * np.pi * np.cumsum(17 - 7 * u) / R + .8 * np.sin(2 * np.pi * 2.3 * u * t)) * np.exp(-3 * u)
    x = norm(chest(f + .8 * w + .25 * norm(noise(t)), BIG, 1.25 - .8 * u)) * e * flutter
    purr = norm(take(RPG + 'creature_monster_03.ogg', .05, min(t, 2.4), rate=.35, i=.25, o=1.2)); return room(balance(hp(put((x, 1), (purr, .2, .1)), 60), [-8, -3, 0, 0, -1, -2, -4, -7, -12], 14), 1.4, .22)

def leather(k): return whole(GEAR + f'quiver-leather-squeeze-{k + 1:02d}.wav', .5, rate=.6)
def dragon_wing(i):
    """One stroke down: the skin fills with a clap, forty square metres of air go with it, the leather creaks after."""
    a = .13; fill = cut('foley_hits', [4.58, 7.02, 2.4, 11.38][i], .3, rate=.5); sail = whole(GEAR + f'boots-leather-jump-0{i % 3 + 1}.wav', .5, rate=.55)
    gust = take('torch_wave', [6.1, 3.4, 8.6, 1.6][i], .95, rate=.7, i=.12, o=.6); rush = sweep(.95, 210, 780, 1.5, .3)
    x = put((sweep(.95, 70, 150, 1., .26), .9), (rush, .85), (gust, .8, .02), (norm(fill), .75, a), (norm(sail), .7, a + .01), (leather(i * 3), .32, a + .16), (hp(sweep(.6, 2400, 5200, 1.2, .3), 900), .22, .05), (sub(66, 40, .5), .5, a))
    return room(balance(air(x, .6, 3500), [-2, 1, 0, -1, -2, -3, -5, -8, -13], 10), .8, .14)
def claws(i, n=5):
    """Claws as long as an arm set on stone: they tick, they bite, one drags."""
    return put(*[(snap(cut(*TOOLS[(i + j) % 5], .2, rate=rng.uniform(.62, .9)), .8), rng.uniform(.45, 1), rng.uniform(0, .13) + j * .018) for j in range(n)], (take('slide', [3.4, 9.7, 13.4][i % 3], .5, rate=1.1, i=.03, o=.3), .35, .05), (take('metal_scrape', [3.2, 8.63, 11.03][i % 3], .28, rate=.8, i=.02, o=.2), .1, .06))
def dragon_claw(i):
    """A foot finds the edge."""
    x = put((claws(i), 1), (cut(*HEAVY[i], .45, rate=.7), .75, .01), (sub(74, 40, .35), .45, .01), (grains(.9, 110, (900, 7000), (1, 7), 1.2), .22, .08), (leather(i * 2 + 1), .25, .12))
    return room(balance(x, [-3, -1, -1, -1, -1, -1, -2, -5, -10], 10), .7, .18)
def dragon_land(i):
    """Four feet and the weight of a house, one after the other; grit runs off the ledge."""
    x = put((claws(i, 4), .7), (cut(*HEAVY[i + 1], .8, rate=.5), 1, .03), (claws(i + 2, 6), .9, .21), (cut(*HEAVY[i + 3], .8, rate=.55), .9, .24), (sub(62, 30, .9), .9, .04), (sub(56, 30, .7), .6, .25), (cut(*STONES[i], .8, rate=.7), .5, .05), (take('slide_small', [1.6, 6.2][i], 1.6, i=.1, o=1.1), .3, .35), (grains(1.6, 180, (900, 7000), (1, 7), 1.1), .25, .2), (dragon_wing(i).mean(1), .35, .02))
    return room(balance(x, [1, 1, 0, -1, -2, -2, -3, -6, -11], 10), 1.1, .2)

def dragon_call(_):
    """Its call over the city: it rises out of the chest, opens, stands, and comes down. Not a threat: a horn that is alive. The hills answer."""
    t = 4.4; n = secs(t); u = np.linspace(0, 1, n); k = np.arange(n) / R
    # In semitones over 100 Hz: up a fifth, a little over it, held with a slow waver, and home.
    note = np.interp(u, [0, .1, .24, .32, .62, .82, 1], [-5, -1.5, 5.5, 7, 7.3, 3.5, -6]); note = lp(note - note[0], 5, 1) + note[0]
    note = note + .22 * np.sin(2 * np.pi * 4.6 * k) * np.clip((u - .3) * 5, 0, 1) + .12 * lp(rng.standard_normal(n), 6) / .015 * .6
    p = 2 ** (note / 12)
    # The reeds are the cords, the pipe the length of the neck, a creature's roar what is rough in it.
    reed = norm(glide(VC + 'harmonica/Hohner-Special20_Soft_C3.wav', .35, p * 100 / 261.5)); low = norm(glide(VC + 'harmonica/Hohner-Special20_Soft_G3.wav', .4, p * 50 / 392))
    pipe = norm(glide(VC + 'organ/NT5_Man3Quiet_C2_rr1.wav', .5, p * 100 / 130.8)); over = norm(glide(VC + 'recorder/AltRecorder_SusVib_F3_rr1_Main.wav', 1., p * 200 / 349))
    r = raw(RPG + 'creature_roar_03.ogg'); r = np.concatenate([r[secs(.08):secs(.8)], r[secs(.8):secs(.08):-1]] * 4); rough = norm(np.interp(np.cumsum(p * .5), np.arange(len(r)), r))
    open_ = np.interp(u, [0, .2, .34, .65, 1], [.15, .6, 1.25, 1.1, .2]); e = np.interp(u, [0, .03, .2, .34, .62, .85, 1], [0, .32, .7, 1, .92, .42, 0]) ** 1.1
    src = reed + .7 * low + .55 * pipe + .4 * rough * (.6 + .4 * open_)
    y = norm(chest(drive(src, 1.6), ((130, 60, .9), (280, 90, 1), (560, 150, 1), (980, 240, .85), (1900, 500, .55), (3300, 900, .4), (6200, 2200, .22)), open_)) + .25 * norm(src) + .1 * over * open_
    wind = norm(take('flamethrower', FT[2], t, rate=.8, i=.1, o=1.2))[:n] * open_
    dry = norm(put((y * e, 1), (wind * e, .16), (norm(noise(t)) * 0 + bp(noise(t), 2500, 9000) * e * open_, .05))); dry = air(excite(dry, .25, 2000), .5, 3500)
    far = lambda d, g, b: (lp(dry, b, 1), g, d)
    return room(balance(put((dry, 1), far(.47, .2, 3200), far(.98, .13, 2400), far(1.71, .08, 1700)), [-10, -2, 0, 0, -1, -2, -4, -7, -12], 8), 2.8, .26, 6000)

DRAGON = {
    'dragon_in': (-22, 2, dragon_in), 'dragon_out': (-20, 3, dragon_out), 'dragon_wing': (-15, 4, dragon_wing), 'dragon_claw': (-18, 3, dragon_claw), 'dragon_land': (-14, 2, dragon_land), 'dragon_call': (-15, 1, dragon_call),
}
