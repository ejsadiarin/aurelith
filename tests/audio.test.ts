import { existsSync, readdirSync } from 'node:fs';
import { choose, PIECES } from '../src/audio/music/pieces';
import { mulberry32 } from '../src/world/noise';
import { describe, expect, it } from 'vitest';
import { BODIES, HARD_BODIES, bodyCue, MATTERS, TOUCHES, bodyOf, footSurface, groundMatter, touchOf, type GroundQuery } from '../src/audio/matter';
import { CUES, CUE_IDS, SAMPLE_FAMILIES, pickIndex, resolveCue, vary } from '../src/audio/cues';
import * as THREE from 'three';
import { AudioBridge, type AudioBridgeHost } from '../src/core/AudioBridge';
import { TypedEventBus, type CombatEventMap } from '../src/core/events';
import { CUE_TRIM } from '../src/audio/levels';
import { airCutoff, distanceGain, stereoSide } from '../src/audio/spatial';
import { WEAPON_FAMILIES } from '../src/game/builds';
import { TIDAL_FORMS } from '../src/game/content';
import { SLOT_CATEGORY } from '../src/game/loadout';
import type { SpellId } from '../src/game/types';

const SPELLS: SpellId[] = ['bolt', 'starfall', 'nova', 'beam', 'mend', 'step', 'zoltraak', 'purple', 'rasengan', 'breath', 'cleave', 'thunder', 'ward'];

describe('audio cues (#17)', () => {
  it('every ability has a unique cue with release and impact layers', () => {
    const ids = [...SPELLS, ...TIDAL_FORMS.map((_, i) => `tidal:${i}`), 'basic:mage', 'basic:warrior', 'basic:ranger', 'zoltraak_charged', 'honoikazuchi'];
    for (const id of ids) {
      const cue = CUES[id];
      expect(cue, id).toBeDefined();
      expect(cue.release.samples?.length || cue.release.synth?.length, `${id} release`).toBeTruthy();
      expect(cue.impact?.samples?.length || cue.impact?.synth?.length, `${id} impact`).toBeTruthy();
    }
    // Unique: no two abilities share the same cue object.
    expect(new Set(ids.map((id) => CUES[id])).size).toBe(ids.length);
  });

  it('a held charge opens up as it fills (#108)', () => {
    for (const id of ['rasengan', 'thunder', 'moonfang', 'cannon', 'dawnbringer', 'gravity']) {
      const c = CUES[id].charge;
      expect(c, id).toBeDefined();
      expect(c!.to, id).toBeGreaterThan(c!.from);
      expect(c!.beds.length, id).toBeGreaterThan(0);
    }
  });

  it('every skill in the pool has a sound, and so does every weapon', () => {
    // The identities skills are named here until their ids are in SLOT_CATEGORY on every branch.
    const added = ['sunrend', 'cinderquake', 'dayarc', 'unbowed', 'risingsun', 'galedraw', 'skyclap', 'stormlance', 'zoltrain', 'zolrain', ...TIDAL_FORMS.map((_, i) => `tide${i + 1}`)];
    for (const id of [...Object.keys(SLOT_CATEGORY), ...added]) expect(resolveCue(id, 'mage'), id).toBe(id);
    for (const family of WEAPON_FAMILIES) {
      const cue = CUES[resolveCue('basic', family)!];
      expect(cue?.release, family).toBeDefined();
      expect(cue?.impact, family).toBeDefined();
    }
  });

  it('a water form sounds when it is cast and when it lands', () => {
    // Cast as `tide1`…`tide11`, landing as `tidal0`…`tidal10`.
    TIDAL_FORMS.forEach((_, i) => {
      expect(CUES[resolveCue(`tide${i + 1}`, 'katana')!].release, `tide${i + 1}`).toBeDefined();
      expect(CUES[resolveCue(`tidal${i}`, 'katana')!].impact, `tidal${i}`).toBeDefined();
    });
  });

  it('the files on disk are exactly the families in the table', () => {
    const wanted = Object.entries(SAMPLE_FAMILIES).flatMap(([f, n]) => Array.from({ length: n }, (_, i) => `${f}_${i}.ogg`));
    expect(readdirSync('public/assets/audio/sfx').filter((f) => f.endsWith('.ogg')).sort()).toEqual(wanted.sort());
  });

  it('the beach plays its recording by day, the lullaby and the written tune by turns in the evening (#144, #138)', () => {
    const beach = PIECES.beach!;
    const [day, lullaby] = [beach.forms.length, beach.forms.length + 1];
    const rnd = mulberry32(7);
    expect([choose(beach, -1, rnd), choose(beach, day, rnd), choose(beach, 0, rnd)]).toEqual([day, day, day]);
    let last = choose(beach, -1, rnd, true);
    expect(last).toBe(lullaby);
    const heard = new Set<number>();
    for (let i = 0; i < 60; i++) {
      const next = choose(beach, last, rnd, true);
      expect(next === lullaby).toBe(last !== lullaby);
      heard.add((last = next));
    }
    expect(heard.has(day)).toBe(false);
    expect(heard.size).toBe(beach.forms.length + 1);
    // A place without recordings: its tune, never the same way twice in a row.
    const valley = PIECES.skyfall!;
    last = choose(valley, -1, rnd);
    expect(last).toBe(0);
    for (let i = 0; i < 40; i++) {
      const next = choose(valley, last, rnd, i > 20);
      expect(next).not.toBe(last);
      last = next;
    }
    for (const take of beach.takes!) expect(existsSync(`public/assets/audio/music/${take.file}.ogg`)).toBe(true);
  });

  it('every cue has a measured level', () => {
    for (const id of CUE_IDS) expect(CUE_TRIM[id], `${id}: run scripts/audio-levels.ts --write`).toBeDefined();
  });

  it('every sample a cue names is shipped', () => {
    for (const id of CUE_IDS) {
      const cue = CUES[id];
      for (const layer of [cue.release, cue.impact, cue.tail]) {
        for (const s of layer?.samples ?? []) expect(SAMPLE_FAMILIES[s.family], `${id} → ${s.family}`).toBeGreaterThan(0);
      }
    }
  });

  it('resolves sources to cues', () => {
    expect(resolveCue('basic', 'warrior')).toBe('basic:warrior');
    expect(resolveCue('basic', 'greataxe')).toBe('basic:greataxe');
    expect(resolveCue('tidal3', 'mage')).toBe('tidal:3');
    expect(resolveCue('tidal:10', 'mage')).toBe('tidal:10');
    expect(resolveCue('zoltraak', 'mage', 0.2)).toBe('zoltraak');
    expect(resolveCue('zoltraak', 'mage', 0.8)).toBe('zoltraak_charged');
    expect(resolveCue('thunder', 'mage', 1)).toBe('honoikazuchi');
    expect(resolveCue('purple', 'mage')).toBe('purple');
    expect(resolveCue('nonsense', 'mage')).toBeNull();
  });

  it('varies pitch within ±4 % and never repeats a sample twice in a row', () => {
    for (let i = 0; i < 200; i++) {
      const v = vary(Math.random);
      expect(v.rate).toBeGreaterThanOrEqual(0.96);
      expect(v.rate).toBeLessThanOrEqual(1.04);
    }
    let last = -1;
    for (let i = 0; i < 200; i++) {
      const n = pickIndex('punch', Math.random, last);
      expect(n).not.toBe(last);
      last = n;
    }
  });

  it('cataclysm cues are the signature arts', () => {
    expect(CUES.purple_go.weight).toBe('cataclysm');
    expect(CUES.honoikazuchi.weight).toBe('cataclysm');
  });
});

describe('spatial audio (#17)', () => {
  const at = { x: 0, y: 2, z: 10 };
  const fwd = { x: 0, y: 0, z: -1 };
  const up = { x: 0, y: 1, z: 0 };

  it('an enemy to the listener’s left is heard on the left', () => {
    expect(stereoSide(at, fwd, up, { x: -6, y: 2, z: 6 })).toBeLessThan(-0.5);
    expect(stereoSide(at, fwd, up, { x: 6, y: 2, z: 6 })).toBeGreaterThan(0.5);
    expect(Math.abs(stereoSide(at, fwd, up, { x: 0, y: 2, z: 0 }))).toBeLessThan(1e-6);
  });

  it('turning the camera turns the stage', () => {
    // Looking along +x: the right-hand side is +z.
    expect(stereoSide(at, { x: 1, y: 0, z: 0 }, up, { x: 5, y: 2, z: 16 })).toBeGreaterThan(0.5);
  });

  it('distance attenuates and darkens', () => {
    expect(distanceGain(3)).toBe(1);
    expect(distanceGain(60)).toBeLessThan(distanceGain(20));
    expect(airCutoff(0)).toBeGreaterThan(airCutoff(50));
    expect(airCutoff(1000)).toBeGreaterThanOrEqual(1400);
  });
});

describe('what a blow meets (#153)', () => {
  const ground = (o: Partial<GroundQuery>): string => groundMatter({ region: 'halo-fields', y: 1, up: 1, path: 5, deck: false, shore: false, paved: false, ...o });

  it('knows the ground', () => {
    expect(ground({})).toBe('grass');
    expect(ground({ path: -0.2 })).toBe('earth');
    expect(ground({ region: 'mountains' })).toBe('stone');
    expect(ground({ region: 'sundered-spires', y: 2 })).toBe('grass');
    expect(ground({ region: 'sundered-spires', y: 12 })).toBe('stone');
    expect(ground({ up: 0.5 })).toBe('stone');
    expect(ground({ paved: true })).toBe('stone');
    expect(ground({ region: 'beach' })).toBe('sand');
    expect(ground({ shore: true })).toBe('sand');
    expect(ground({ region: 'pale-steppe' })).toBe('snow');
    expect(ground({ region: 'beach', deck: true })).toBe('wood');
    expect(footSurface('snow')).toBe('dirt');
    expect(footSurface('ice')).toBe('stone');
  });

  it('knows the bodies and the weapons', () => {
    expect(bodyOf({ kind: 'husk' })).toBe('bone');
    expect(bodyOf({ kind: 'husk', elite: true })).toBe('armour');
    expect(bodyOf({ kind: 'golem' })).toBe('stone');
    expect(bodyOf({ kind: 'warden' })).toBe('armour');
    expect(bodyOf({ kind: 'wisp' })).toBe('spirit');
    expect(bodyOf({ kind: 'dummy', dummy: { type: 'sentinel' } })).toBe('straw');
    expect([touchOf('katana'), touchOf('greataxe'), touchOf('wand'), touchOf('bow')]).toEqual(['edge', 'axe', 'force', 'arrow']);
  });

  it('has a sound for every meeting', () => {
    for (const body of BODIES) for (const hand of WEAPON_FAMILIES) for (const strong of [false, true]) expect(CUES[bodyCue(body, hand, strong)], `${body} ${hand}`).toBeDefined();
    for (const matter of MATTERS) {
      expect(CUES[`destroy:${matter}`], matter).toBeDefined();
      for (const touch of TOUCHES) expect(CUES[`strike:${matter}:${touch}`], `${matter} ${touch}`).toBeDefined();
    }
  });

  it('steel rings on steel, magic breaks on it', () => {
    expect([...HARD_BODIES]).toEqual(['armour', 'stone']);
    expect(CUES[bodyCue('armour', 'katana', false)].release.samples![0].family).toBe('steel_hit');
    expect(CUES[bodyCue('armour', 'staff', true)].release.samples![0].family).toBe('magic_steel');
  });

  it('holding a Zoltraak makes no sound', () => {
    expect(CUES.zoltraak.charge).toBeUndefined();
  });

  it('brings down rubble only where there is stone', () => {
    const grit = (id: string, part: 'release' | 'impact' = 'release'): boolean => CUES[id][part]!.samples!.some((l) => l.family === 'hit_dust' || l.family.startsWith('rock_'));
    for (const hand of WEAPON_FAMILIES) {
      expect(grit(`basic:${hand}`, 'impact'), hand).toBe(false);
      expect(grit(`basic:${hand}:strong`), hand).toBe(false);
    }
    expect(BODIES.filter((b) => grit(bodyCue(b, 'greataxe', false)))).toEqual(['stone']);
    expect(grit('enemy:hit') || grit('enemy:death')).toBe(false);
  });
});

describe('combat bus to cues (#108)', () => {
  it('plays the weapon in hand, and both halves of a water form', () => {
    const played: string[] = [];
    const events = new TypedEventBus<CombatEventMap>();
    let weapon: string | undefined = 'greataxe';
    const audio = { cue: (id: string, o: { part?: string }) => played.push(`${id} ${o.part}`) };
    const host = { audio, events, camera: new THREE.PerspectiveCamera(), playerPos: new THREE.Vector3(), classId: () => 'warrior', weapon: () => weapon, takeChargeRatio: () => 0 };
    const bridge = new AudioBridge(host as unknown as AudioBridgeHost);
    const point = new THREE.Vector3();
    events.emit('cast', { id: 'basic', source: 'player', point });
    events.emit('cast', { id: 'tide3', source: 'player', point } as unknown as CombatEventMap['cast']);
    events.emit('hit', { source: 'tidal2', point } as unknown as CombatEventMap['hit']);
    weapon = undefined;
    events.emit('cast', { id: 'basic', source: 'player', point });
    expect(played).toEqual(['basic:greataxe release', 'tide3 release', 'tidal:2 impact', 'basic:warrior release']);
    bridge.dispose();
  });

  it('one swing through several enemies is one sound, and a strong blow has its own', () => {
    const played: string[] = [];
    const events = new TypedEventBus<CombatEventMap>();
    let weapon = 'katana';
    const audio = { cue: (id: string, o: { part?: string }) => played.push(`${id} ${o.part}`), holdShot: (id: string) => played.push(`${id} held`) };
    const host = { audio, events, camera: new THREE.PerspectiveCamera(), playerPos: new THREE.Vector3(), classId: () => 'warrior', weapon: () => weapon, takeChargeRatio: () => 0 };
    const bridge = new AudioBridge(host as unknown as AudioBridgeHost);
    const hit = (o: object): void => events.emit('hit', { source: 'basic', weight: 'light', crit: false, target: { kind: 'husk', alive: true }, point: new THREE.Vector3(), ...o } as unknown as CombatEventMap['hit']);
    hit({});
    hit({});
    hit({ crit: true });
    hit({ target: { kind: 'husk', alive: false } });
    // Each with the body it goes into.
    expect(played).toEqual(['basic:katana impact', 'body:bone undefined', 'basic:katana:strong undefined', 'body:bone:strong undefined']);
    events.emit('meet', { matter: 'stone', point: new THREE.Vector3(), under: false });
    expect(played.at(-1)).toBe('strike:stone:edge undefined');
    // An arrow is heard when it leaves the string, not at the press.
    weapon = 'bow';
    events.emit('cast', { id: 'basic', source: 'player', point: new THREE.Vector3() });
    expect(played.at(-1)).toBe('basic:bow held');
    bridge.dispose();
  });

  it('no landed blow is made of a bell, a ping or a swept tone', () => {
    for (const hand of WEAPON_FAMILIES) {
      const layers = [CUES[`basic:${hand}`].impact!, CUES[`basic:${hand}:strong`].release];
      for (const layer of layers) {
        expect(layer.synth ?? [], hand).toEqual([]);
        expect(layer.samples!.some((l) => l.family === 'hit_body' || l.family === 'hit_force'), hand).toBe(true);
        // With the body's own answer three layers and more, so ten in a row never come out the same.
        expect(layer.samples!.length, hand).toBeGreaterThanOrEqual(3);
      }
    }
  });
});
