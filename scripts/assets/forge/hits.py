"""What a blow meets: steel, timber, grass over soil, sand, snow, water, ice, stone, bone."""
from .dsp import *

CRISP = [-7, -2, -2, -3, -3, -4, -6, -10, -18]
STEEL = [-16, -9, -6, -5, -3, 0, 0, -4, -11]
TIMBER = [-9, -2, 0, -1, -1, -1, -3, -7, -15]

SWORDS = [('sword_hits', 3.44), ('sword_hits', 6.28), ('sword_hits', 15.32), ('sword_hits', 19.87), ('sword_hits', 22.49), ('sword_hits', 28.03)]
BIG = [('sword_big', .74), ('sword_big', 5.07), ('sword_big', 18.58), ('sword_big', 23.42), ('sword_big', 27.47)]
TAPS = [6., 11.19, 13.41, 17.74]
PLATE = [('metal_hits', .57), ('metal_hits', 2.9), ('metal_hits', 5.14), ('metal_hits', 8.07), ('metal_hits', 12.82), ('metal_hits', 15.31)]
BODY = [('sweeteners', .68), ('sweeteners', 2.35), ('sweeteners', 6.47), ('sweeteners', 9.48), ('sweeteners', 11.14)]

def steel_hit(i):
    """An edge on worn plate: tick, clang, the plate's own dull body, a short ring that is let die."""
    a = cut(*SWORDS[i], .55, out=.45); b = cut(*PLATE[i % 6], .3, rate=.92); c = cut(*BODY[i % 5], .22, rate=1.1)
    x = put((snap(a, .8), 1), (b, .6, .001), (c, .5), (grains(.09, 26, (3000, 11000)), .16, .002), (hp(raw_clash(i), 2500), .22, .002))
    return room(balance(excite(x, .25), STEEL, 9), .32, .16)
def raw_clash(i): return cut('sword_taps', TAPS[i % 4], .32, out=.28)
def steel_big(i):
    a = cut(*BIG[i], .8, rate=.9, out=.7); b = cut('anvil', [7.84, 8.76, 9.63][i % 3], .4, rate=.72); c = cut(*BODY[(i + 2) % 5], .34, rate=.8)
    x = put((snap(a, .8), 1), (b, .55), (c, .85), (cut(*PLATE[i], .3, rate=.7), .6, .012), (grains(.14, 40, (2500, 10000)), .18, .004)); return room(balance(excite(x, .25), [-9, -4, -4, -4, -3, -1, -2, -5, -12], 9), .45, .2)
def magic_steel(i):
    """A burst of light against plate: a pressed front, sparks skating off, the plate humming under it."""
    p = cut(*PLATE[i + 1], .45, rate=.8, out=.4); f = sweep(.32, 5200, 900, .9, .04); q = arc(.22, 160)
    ring = sum(np.sin(2 * np.pi * f0 * np.arange(secs(.6)) / R) * decay(secs(.6), t) * g for f0, t, g in ((311 * (1 + i * .06), .5, .5), (787, .34, .35), (1423, .24, .3), (2210, .2, .2), (3390, .14, .14)))
    x = put((cut(*BODY[i], .3, rate=.95), .9), (snap(p, .8), .8, .003), (f, .6), (q * decay(len(q), .25), .3, .004), (raw_clash(i + 1), .25, .004), (ring, .16, .003)); return room(balance(x, [-9, -4, -4, -4, -3, -1, -2, -5, -11], 8), .5, .24)
def arrow_steel(i): return room(balance(put((snap(cut('sword_taps', [6., 11.19, 13.41][i], .3, out=.26), 1), 1), (cut('arrow_hard', .64, .2, rate=1.15), .7), (cut(*PLATE[i], .16), .4)), STEEL, 9), .25, .14)

CHOPS = [('axe_door', 1.26), ('axe_door', 11.62), ('axe_door', 19.81), ('machete', .49), ('machete', 4.52)]
TREE = [('axe_tree', 1.78), ('axe_tree', 3.32), ('axe_tree', 5.61), ('axe_tree', 7.64), ('axe_tree', 9.34)]
SNAPS = [('stick_break', 9.79), ('stick_break', 13.14), ('sticks_break', 4.98), ('sticks_break', 2.14), ('stick_break', 3.29)]
def wood_cut(i):
    """An edge into living wood: the bite, the trunk answering, fibres tearing."""
    x = put((snap(air(cut(*CHOPS[i], .34), .4), 1.2), 1), (cut(*TREE[i], .3), .9, .001), (cut(*SNAPS[i], .16), .3, .012), (cracks(.16, 14), .22, .008)); return room(balance(x, TIMBER, 10), .3, .15)
def wood_axe(i):
    x = put((snap(air(cut(*CHOPS[i], .45, rate=.82), .4), 1.4), 1), (cut(*TREE[i], .4, rate=.76), 1.1), (cut('axe_hits', [4.51, 5.51, 8.93][i % 3], .4, rate=.8), .7), (cut(*SNAPS[i], .4), .5, .02), (cracks(.34, 34, (700, 6000)), .34, .012), (cut(*BODY[i], .3, rate=.75), .5)); return room(balance(x, [-4, 0, 0, -1, -1, -2, -3, -7, -14], 10), .45, .2)
def wood_push(i): return room(balance(put((cut('ram', [1.21, 4.24, 9.1][i], .4), .9), (snap(cut(*TREE[i + 1], .3, rate=.9), 1), .9), (cut(*SNAPS[i + 1], .2), .35, .008), (sweep(.25, 3000, 700, 1, .05), .3)), TIMBER, 10), .4, .18)
def arrow_wood(i): return room(balance(put((snap(cut('arrow_hard', .64, .22, rate=[1, .93, 1.08][i]), 1), 1), (snap(cut('axe_tree', [1.78, 4.36, 8.08][i], .14, rate=1.3), 1), .6), (cut('arrow_wood', 10.05, .3, rate=[1, 1.05, .96][i]), .4)), TIMBER, 11), .22, .12)
def wood_break(i): return room(balance(put((cut('smash_wood', [4.95, 6.98, 19.81][i], .7), .6), (snap(cut(*SNAPS[i], .5), 1), .9), (cut(*SNAPS[(i + 2) % 5], .4, rate=.8), .7, .07), (cut(*CHOPS[i], .4, rate=.75), .8), (cracks(.6, 60, (600, 6000)), .3, .02)), [-5, -1, 0, -1, -2, -3, -5, -10, -18], 11), .5, .2)

DIG = [('dig2', 3.10), ('dig2', 10.21), ('dig2', 13.01), ('dig2', 17.57), ('dig2', 20.01)]
SOIL = [('sandbags', 8.03), ('sandbags', 9.61), ('sandbags', 10.95), ('sandbags', 11.26), ('sandbags', 7.73)]
def blades(t, i): b = take('brush', [.95, 3.1, 3.98, 5.1, 7.1][i % 5], t, rate=1.2, i=.004, o=t * .6); return air(b, .7, 7000)
def grass_cut(i):
    """The stems first, dry and quick; then the ground they stand in."""
    x = put((snap(blades(.2, i), .8), .75), (sweep(.13, 3000, 7000, .8, .3), .35), (cut(*SOIL[i], .24), .95, .022), (air(cut(*DIG[i], .28, rate=1.1), .4), .55, .024), (blades(.28, i + 2), .3, .075), (grains(.22, 24, (1500, 6000)), .1, .05)); return room(balance(x, [-6, -1, -2, -5, -6, -5, -5, -7, -14], 9), .2, .08)
def earth_hit(i):
    x = put((cut(*SOIL[i], .28, rate=.92), 1), (snap(air(cut(*DIG[(i + 1) % 5], .3), .5), 1), .8, .002), (cut('dig1', [2.89, 3.22, .1][i % 3], .3), .4, .004), (grains(.35, 70, (900, 6000)), .2, .03)); return room(balance(x, [-4, 0, -1, -4, -6, -7, -8, -11, -18], 9), .25, .1)
def sand_hit(i):
    """A soft thump, then the sheet of grains thrown up, and their rain."""
    k = secs(.42); hiss = hp(rng.standard_normal(k), 1800) * (.25 + .75 * np.abs(lp(rng.standard_normal(k), 90)) / .08) * np.exp(-np.arange(k) / R * 9); hiss = lp(hiss, 11000)
    x = put((cut(*SOIL[i], .22, rate=1.05), .85), (snap(cut('dig1', [2.89, .1, 3.22, 4.46][i % 4], .3, rate=1.1), .8), .8, .002), (norm(hiss), .5, .006), (grains(.55, 260, (3000, 11000), (.4, 2), 1.3), .34, .04)); return room(balance(x, [-7, -2, -4, -8, -8, -5, -3, -4, -9], 10), .16, .05)
def snow_hit(i):
    """Snow packs: a creak of crystals under the thump."""
    a = 'oga-freeze-spell/freeze.wav'; k = secs(.2); crunch = grains(.2, 170, (900, 5200), (1, 5), 1.1)
    x = put((cut('snow_fall', [5.05, 10.67, 16.59][i % 3], .4), .8), (snap(crunch, .6), .55, .006), (grains(.3, 120, (2500, 9000), (.5, 2), 1.4), .22, .05), (air(cut('dig2', DIG[i][1], .22, rate=1.25), .5), .35, .004)); return room(balance(x, [-6, -1, -2, -4, -5, -5, -6, -9, -15], 9), .14, .05)

W40 = 'oga-40-cc0-water/water-splash-slime-sfx.x/'
def splashes():
    return sorted(p.relative_to(SRC).as_posix() for p in (SRC / W40).glob('splash_*.ogg'))
S = splashes()
def spl(k, rate=1., t=1.1): x = raw(S[k % len(S)]); a = int(np.argmax(np.abs(x) > np.abs(x).max() * .08)); return norm(fade(speed(x[a:a + secs(t * rate)], rate), .001, .25))
def water_cut(i):
    """The sheet the edge throws up, the hole closing behind it, drops coming down."""
    x = put((snap(spl([1, 5, 9, 11, 3][i], 1.), .5), .8), (air(cut('splash2', SPL2[i], .6, rate=1.05), .9, 6500), .7), (sweep(.22, 1500, 6000, .9, .25), .4), (cut(*SOIL[i], .16, rate=1.2), .4, .004), (drops(.6, 46), .3, .06), (hp(grains(.7, 90, (3500, 11000), (.5, 2.5), 1), 3000), .16, .12)); return room(balance(x, [-8, -3, -3, -4, -4, -4, -4, -6, -12], 10), .4, .16)
def water_big(i):
    x = put((snap(spl([0, 4, 8][i], .72, 1.4), .5), .9), (air(cut('jump_in', JUMP[i], 1.1), 1, 5500), 1), (cut(*BODY[i], .3, rate=.7), .6), (sweep(.5, 900, 5000, 1.1, .2), .5, .01), (drops(1.1, 90, (300, 3000)), .3, .1), (hp(grains(1.2, 200, (3000, 11000), (.5, 3), .9), 2500), .24, .15)); return room(balance(x, [-3, 0, -1, -2, -3, -4, -5, -8, -14], 10), .6, .2)
SPL2 = [2.38, 3.2, 4.27, 18.94, 25.08]; JUMP = [1.39, 5., 7.44]

STONES = [('stone_wall', 7.5), ('stone_wall', 11.4), ('stone_wall', 19.05), ('stone_wall', 27.93), ('stone_wall', 3.64)]
TOOLS = [('stone_tools', 2.21), ('stone_tools', 7.55), ('stone_tools', 17.12), ('stone_tools', 20.16), ('stone_tools', 23.17)]
HEAVY = [('stone_heavy', 2.64), ('stone_heavy', 4.54), ('stone_heavy', 6.66), ('stone_heavy', 8.55), ('stone_heavy', .21)]
def stone_edge(i):
    x = put((snap(cut(*TOOLS[i], .35), 1), 1), (cut(*SWORDS[i], .3, out=.28), .4), (cut(*HEAVY[i], .3, rate=1.15), .7), (cut('sword_slides', [4.52, 7.15, 8.02, 2.14, 1.17][i], .22, out=.2), .28, .015), (grains(.4, 60, (1500, 8000), (1, 6)), .24, .02)); return room(balance(x, [-10, -4, -3, -3, -2, -1, -2, -5, -12], 9), .45, .2)
def stone_hit(i):
    x = put((snap(air(cut(*HEAVY[i], .5, rate=.95), .5), 1), 1), (cut(*STONES[i], .5), .8, .002), (grains(.6, 80, (900, 7000), (1, 8)), .3, .03), (cut(*BODY[i], .25, rate=.85), .5)); return room(balance(x, [-4, 0, -1, -2, -2, -3, -4, -8, -15], 10), .5, .2)
def stone_burst(i):
    x = put((whole('boom2', 1.3, rate=[1, .9, 1.1][i]), .8), (stone_mono(i), 1), (cut(*STONES[i], .8, rate=.7), .8, .03), (take('slide_small', [.6, 1.0, 5.45][i], 1.5, i=.03, o=1), .7, .08), (grains(1.5, 240, (700, 6500), (1, 9), 1.5), .32, .06), (sub(74, 32, .8), .5)); return room(balance(x, [-1, 0, -1, -2, -3, -4, -5, -9, -16], 10), .9, .22)
def stone_mono(i): return cut(*HEAVY[i], .6, rate=.72)
def stone_crumble(i): return room(balance(put((take('slide_small', [1.6, 6.2, 8.6][i], 1.8, i=.02, o=1.2), 1), (cut(*STONES[i + 1], .7), .5, .1), (grains(1.7, 200, (900, 7500), (1, 7), 1.1), .35)), [-8, -4, -2, -2, -2, -3, -4, -7, -14], 9), .6, .16)

def bone_hit(i): return room(balance(put((snap(cut(*SNAPS[(i + 3) % 5], .09, rate=.8), 1), .8), (cut('foley_hits', [4.58, 7.02, 2.4, 11.38][i], .2), .8), (cut(*TREE[i], .1, rate=1.5), .5)), [-14, -6, -2, 0, 0, -2, -5, -10, -18], 9), .16, .08)
def edge_in(i):
    """An edge going in: a wet, quick rip with a hard front."""
    x = put((snap(cut('machete', [.49, 4.52, 8.65, 12.33, 15.54][i], .15, rate=1.12), 1), .8), (cut('oga-impact/qubodupImpact.x/qubodupImpact/qubodupImpactMeat02.flac', .03, .2, rate=[1, 1.07, .94, 1.13, .9][i]), .9), (sweep(.12, 6000, 1800, .9, .08), .35), (cut('sword_stab', [2.17, 7.63, 9.74, 14.34, 23.25][i], .16), .3)); return balance(x, [-14, -7, -3, -2, -2, -2, -3, -6, -12], 9)
def ice_hit(i):
    x = put((snap(air(cut('ice_drop', .4, .5, rate=[1, .9, 1.12, 1.05][i]), 1.1, 6000), 1), 1), (air(cut('ice_slab', [.52, 1.44, .04, .52][i], .4, rate=[1, 1.1, 1, .85][i]), 1, 6000), .7), (cracks(.22, 26, (1600, 8000)), .5, .002), (glass(.2), .28), (grains(.5, 110, (3500, 12000), (.5, 3), 1.2), .26, .03)); return room(balance(x, [-10, -5, -4, -4, -3, -1, 0, -2, -7], 11), .5, .22)

HITS = {  # family: (loudness, how many, recipe)
    'steel_hit': (-18, 5, steel_hit), 'steel_big': (-16, 3, steel_big), 'magic_steel': (-17, 3, magic_steel), 'arrow_steel': (-19, 3, arrow_steel),
    'wood_cut': (-18, 5, wood_cut), 'wood_axe': (-16, 3, wood_axe), 'wood_push': (-18, 3, wood_push), 'arrow_thud': (-19, 3, arrow_wood), 'wood_break': (-16, 3, wood_break),
    'grass_cut': (-19, 5, grass_cut), 'hit_earth': (-19, 5, earth_hit), 'sand_hit': (-19, 4, sand_hit), 'snow_hit': (-19, 4, snow_hit), 'water_cut': (-18, 5, water_cut), 'splash_big': (-15, 3, water_big),
    'stone_edge': (-18, 5, stone_edge), 'rock_hit': (-16, 5, stone_hit), 'rock_burst': (-14, 3, stone_burst), 'rock_crumble': (-19, 3, stone_crumble), 'hit_bone': (-21, 4, bone_hit), 'hit_cut': (-20, 5, edge_in), 'ice_hit': (-18, 4, ice_hit),
}
