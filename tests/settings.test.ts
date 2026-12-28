import { describe, expect, it } from 'vitest';
import {
  GRAPHICS_PRESETS,
  STORAGE_KEY,
  SettingsStore,
  defaultSettings,
  detectPreset,
  matchPreset,
  migrateLegacy,
  sanitizeSettings,
} from '../src/core/settings';
import { BindingMap, DEFAULT_BINDINGS, findConflicts, keyLabel, rebind } from '../src/core/bindings';

function memoryStorage(seed: Record<string, string> = {}): Storage {
  const data = new Map(Object.entries(seed));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
    clear: () => data.clear(),
    key: () => null,
    get length() {
      return data.size;
    },
  } as Storage;
}

describe('settings schema', () => {
  it('clamps and repairs bad values', () => {
    const s = sanitizeSettings({
      graphics: { renderScale: 9, shadows: 'mega', fpsCap: 45 },
      audio: { master: -1 },
      controls: { fov: 200, bindings: { skill1: 'Escape', skill7: 'KeyJ' } },
      version: 3,
    });
    expect(s.graphics.renderScale).toBe(1);
    expect(s.graphics.shadows).toBe(defaultSettings().graphics.shadows);
    expect(s.graphics.fpsCap).toBe(0);
    expect(s.audio.master).toBe(0);
    expect(s.controls.fov).toBe(90);
    // Reserved keys are refused; valid ones kept.
    expect(s.controls.bindings.skill1).toBe('KeyQ');
    expect(s.controls.bindings.skill7).toBe('KeyJ');
  });

  it('migrates the pre-settings keys without loss', () => {
    const legacy = migrateLegacy(
      memoryStorage({
        'aurelith.muted': '1',
        'aurelith.hud.scale': '1.2',
        'aurelith.hud.opacity': '0.6',
        'aurelith.reduceFlashes': '1',
        'aurelith.feedback.intensity': '0.5',
        'aurelith.camera.recenter': '0',
      }),
    );
    expect(legacy.audio.muted).toBe(true);
    expect(legacy.interface.hudScale).toBeCloseTo(1.2);
    expect(legacy.interface.hudOpacity).toBeCloseTo(0.6);
    expect(legacy.accessibility.reduceFlashing).toBe(true);
    expect(legacy.accessibility.impactIntensity).toBeCloseTo(0.5);
    expect(legacy.controls.cameraRecenter).toBe(false);
  });

  it('keeps a size for each HUD part, and reads the old map sizes (#151)', () => {
    const old = sanitizeSettings({ version: 8, interface: { minimapSize: 'small', hudScale: 1.1 } }).interface;
    expect(old).toMatchObject({ hudScale: 1.1, mapScale: 0.75, barScale: 1, vitalsScale: 1 });
    expect(sanitizeSettings({ version: 8, interface: { minimapSize: 'large' } }).interface.mapScale).toBeCloseTo(1.3);
    const wild = sanitizeSettings({ version: 8, interface: { barScale: 9, mapScale: 0, minimapSize: 'large', targetScale: 'big', buttonsScale: null } }).interface;
    expect(wild).toMatchObject({ barScale: 1.6, mapScale: 0.6, targetScale: 1, buttonsScale: 1 });
  });

  it('falls back to the save file mute flag', () => {
    const legacy = migrateLegacy(memoryStorage({ 'aurelith.save.v1': JSON.stringify({ muted: true }) }));
    expect(legacy.audio.muted).toBe(true);
  });

  it('chooses a preset from the benchmark and device hints', () => {
    expect(detectPreset(8, 8, false)).toBe('high');
    expect(detectPreset(8, 4, false)).toBe('medium');
    expect(detectPreset(16, 8, false)).toBe('medium');
    expect(detectPreset(40, 8, false)).toBe('low');
    expect(detectPreset(8, 8, true)).toBe('medium');
  });
});

describe('SettingsStore', () => {
  it('persists, notifies by section and path, and survives a reload', () => {
    const storage = memoryStorage();
    const store = new SettingsStore(storage);
    const seen: string[] = [];
    store.on('audio', (_s, changed) => seen.push(`section:${[...changed].join(',')}`));
    store.on('audio.music', () => seen.push('path'));
    store.on('*', () => seen.push('any'));
    expect(store.set('audio.music', 0.25)).toBe(true);
    expect(seen).toEqual(['path', 'section:audio.music', 'any']);
    expect(store.set('audio.music', 0.25)).toBe(false);
    const reloaded = new SettingsStore(storage);
    expect(reloaded.get().audio.music).toBe(0.25);
    expect(JSON.parse(storage.getItem(STORAGE_KEY) ?? '{}').audio.music).toBe(0.25);
  });

  it('applies presets and flips to custom on manual edits', () => {
    const store = new SettingsStore(memoryStorage());
    store.applyPreset('low');
    expect(store.get().graphics.preset).toBe('low');
    expect(store.get().graphics.shadows).toBe(GRAPHICS_PRESETS.low.shadows);
    expect(matchPreset(store.get().graphics)).toBe('low');
    store.set('graphics.bloom', true);
    expect(store.get().graphics.preset).toBe('custom');
    store.set('graphics.bloom', false);
    expect(store.get().graphics.preset).toBe('low');
  });

  it('reverts to a snapshot', () => {
    const store = new SettingsStore(memoryStorage());
    const before = store.snapshot();
    store.set('controls.fov', 80);
    store.set('accessibility.shake', 0);
    store.replace(before);
    expect(store.get().controls.fov).toBe(before.controls.fov);
    expect(store.get().accessibility.shake).toBe(before.accessibility.shake);
  });
});

describe('bindings', () => {
  it('rebinding skill slot 1 to U updates the lookup', () => {
    const { bindings, swapped } = rebind(DEFAULT_BINDINGS, 'skill1', 'KeyP');
    expect(swapped).toEqual([]);
    const map = new BindingMap(bindings);
    expect(map.action('KeyP')).toBe('skill1');
    expect(map.action('KeyQ')).toBeUndefined();
  });

  it('swaps on a clash within a context', () => {
    const { bindings, swapped } = rebind(DEFAULT_BINDINGS, 'buff1', 'Digit4');
    expect(swapped).toEqual(['buff2']);
    expect(bindings.buff2).toBe('Digit3');
    expect(bindings.buff1).toBe('Digit4');
  });

  it('keeps hard-wired alternates', () => {
    const map = new BindingMap(DEFAULT_BINDINGS);
    expect(map.isHeld(new Set(['ArrowUp']), 'moveForward')).toBe(true);
    expect(map.isHeld(new Set(['ShiftRight']), 'dash')).toBe(true);
  });

  it('labels keys for the chips', () => {
    expect(keyLabel('Digit1')).toBe('1');
    expect(keyLabel('KeyG')).toBe('G');
    expect(keyLabel('Minus')).toBe('-');
    expect(keyLabel('ShiftLeft')).toBe('Shift');
  });
});

describe('cast mode (#54)', () => {
  it('defaults to click-cast; v1 settings on the old default move to it, explicit choices stay', async () => {
    const { defaultSettings, sanitizeSettings } = await import('../src/core/settings');
    expect(defaultSettings().controls.castMode).toBe('click');
    const v1 = { ...defaultSettings(), version: 1, controls: { ...defaultSettings().controls, castMode: 'skillshot' } };
    expect(sanitizeSettings(v1).controls.castMode).toBe('click');
    expect(sanitizeSettings(v1).version).toBe(12);
    const quick = { ...v1, controls: { ...v1.controls, castMode: 'quick' } };
    expect(sanitizeSettings(quick).controls.castMode).toBe('quick');
    const v2 = { ...defaultSettings(), controls: { ...defaultSettings().controls, castMode: 'skillshot' } };
    expect(sanitizeSettings(v2).controls.castMode).toBe('skillshot');
  });
});

describe('#57 key layout', () => {
  it('no default key is bound twice in a clashing context', async () => {
    const { ACTIONS, findConflicts } = await import('../src/core/bindings');
    for (const a of ACTIONS) expect(findConflicts(DEFAULT_BINDINGS, a.id, DEFAULT_BINDINGS[a.id]), a.id).toEqual([]);
  });

  it('old settings move to the QERFZXC layout; custom keys follow their job', async () => {
    const { migrateLegacyBindings } = await import('../src/core/bindings');
    expect(migrateLegacyBindings({ starfall: 'Digit1', ward: 'KeyQ', parry: 'KeyR' })).toEqual(DEFAULT_BINDINGS);
    // A custom Cleave key (old slot 5) goes to the slot holding Cleave; a parry
    // key is no action any more (#97).
    const m = migrateLegacyBindings({ cleave: 'KeyJ', parry: 'KeyQ' });
    expect(m.skill5).toBe('KeyJ');
    expect(m.skill1).toBe('KeyQ');
    const v2 = sanitizeSettings({ version: 2, controls: { bindings: { thunder: 'KeyU' } } });
    expect(v2.controls.bindings.skill6).toBe('KeyU');
    expect(v2.version).toBe(12);
  });
});

describe('#107 the stance keys are gone', () => {
  it('saved ones are dropped; a skill key chosen by the player stays', async () => {
    const { ACTIONS, findConflicts: conflicts } = await import('../src/core/bindings');
    const old = { ...DEFAULT_BINDINGS, tidal7: 'Digit5', tidal8: 'Numpad2', tidalRelease: 'Digit5', tidalSpare: 'Digit6' } as Record<string, string>;
    expect(sanitizeSettings({ version: 8, controls: { bindings: old } }).controls.bindings).toEqual(DEFAULT_BINDINGS);
    const custom = sanitizeSettings({ version: 3, controls: { bindings: { ...old, skill2: 'Digit9' } } }).controls.bindings;
    expect(custom.skill2).toBe('Digit9');
    for (const a of ACTIONS) expect(conflicts(custom, a.id, custom[a.id]), a.id).toEqual([]);
  });
});

describe('#97 the parry key goes; right click is the camera', () => {
  const at = (version: number, over: Record<string, string>) =>
    sanitizeSettings({ version, controls: { bindings: { ...DEFAULT_BINDINGS, ...over } } });

  it('the default parry on the right button just disappears', () => {
    const s = at(5, { parry: 'Mouse2' });
    expect(s.version).toBe(12);
    expect(s.controls.bindings).toEqual(DEFAULT_BINDINGS);
    expect('parry' in s.controls.bindings).toBe(false);
    expect(s.controls.parryNotice).toBe('');
  });

  it('a chosen parry key is dropped and remembered until it has been explained', () => {
    const s = at(5, { parry: 'KeyJ' });
    expect(s.controls.parryNotice).toBe('KeyJ');
    // Saved again before it was told: still waiting; once cleared it stays cleared.
    expect(sanitizeSettings(s).controls.parryNotice).toBe('KeyJ');
    expect(sanitizeSettings({ ...s, controls: { ...s.controls, parryNotice: '' } }).controls.parryNotice).toBe('');
  });

  it('nothing stays on the right button: what a parry swap put there takes its key back', () => {
    const s = at(5, { parry: 'KeyQ', skill1: 'Mouse2' });
    expect(s.controls.bindings.skill1).toBe('KeyQ');
    expect(s.controls.parryNotice).toBe('KeyQ');
    const chosen = at(5, { parry: 'KeyJ', jump: 'Mouse2' });
    expect(chosen.controls.bindings.jump).not.toBe('Mouse2');
    expect(Object.values(at(7, { jump: 'Mouse2' }).controls.bindings)).not.toContain('Mouse2');
  });

  it('cannot be bound any more', async () => {
    const { MOUSE_BINDABLE } = await import('../src/core/bindings');
    expect(MOUSE_BINDABLE.has(2)).toBe(false);
  });
});

describe('#64 flight key', () => {
  it('flight is on O; v4 settings still on H move, a custom key stays', () => {
    expect(DEFAULT_BINDINGS.flight).toBe('KeyO');
    expect(keyLabel('Backquote')).toBe('`');
    const v4 = sanitizeSettings({ version: 4, controls: { bindings: { ...DEFAULT_BINDINGS, flight: 'KeyH' } } });
    expect(v4.controls.bindings.flight).toBe('KeyO');
    expect(v4.version).toBe(12);
    const custom = sanitizeSettings({ version: 4, controls: { bindings: { ...DEFAULT_BINDINGS, flight: 'KeyU' } } });
    expect(custom.controls.bindings.flight).toBe('KeyU');
    // v3 saves take both moves (the parry key and flight).
    const v3 = sanitizeSettings({ version: 3, controls: { bindings: { ...DEFAULT_BINDINGS, flight: 'KeyH', parry: 'Digit4' } } });
    expect(v3.controls.bindings).toEqual(DEFAULT_BINDINGS);
  });
});

describe('#137 the map on backtick', () => {
  it('takes backtick from flight in every saved layout, and nothing is bound twice', () => {
    expect(DEFAULT_BINDINGS.map).toBe('Backquote');
    const { map: _map, ...live } = DEFAULT_BINDINGS;
    // Saved before there was a map, and saved with the map on O.
    for (const bindings of [{ ...live, flight: 'Backquote' }, { ...live, flight: 'Backquote', map: 'KeyO' }]) {
      expect(sanitizeSettings({ version: 8, controls: { bindings } }).controls.bindings).toEqual(DEFAULT_BINDINGS);
    }
    // Keys the player chose stay.
    const mine = sanitizeSettings({ version: 8, controls: { bindings: { ...live, flight: 'KeyU', map: 'KeyP' } } }).controls.bindings;
    expect([mine.flight, mine.map]).toEqual(['KeyU', 'KeyP']);
    // From v9 on, a choice is a choice.
    const back = sanitizeSettings({ version: 9, controls: { bindings: { ...live, flight: 'Backquote', map: 'KeyO' } } }).controls.bindings;
    expect([back.flight, back.map]).toEqual(['Backquote', 'KeyO']);
  });
});

describe('#80 swap-build key', () => {
  it('takes H, or a free key when the player already uses H', () => {
    const { swapBuild: _new, ...before } = DEFAULT_BINDINGS;
    expect(sanitizeSettings({ version: 5, controls: { bindings: before } }).controls.bindings.swapBuild).toBe('KeyH');
    const mine = sanitizeSettings({ version: 5, controls: { bindings: { ...before, dodge: 'KeyH' } } }).controls.bindings;
    expect(mine.dodge).toBe('KeyH');
    expect(mine.swapBuild).not.toBe('KeyH');
    expect(Object.values(mine).filter((code) => code === mine.swapBuild)).toHaveLength(1);
  });

  it('v10: M no longer mutes; a key the player chose for it stays', () => {
    const { bindings } = sanitizeSettings(null).controls;
    expect(bindings.mute).toBe('');
    const saved = (mute: string, version: number) => sanitizeSettings({ version, controls: { bindings: { ...bindings, mute } } }).controls.bindings.mute;
    expect(saved('KeyM', 9)).toBe('');
    expect(saved('KeyM', 2)).toBe('');
    expect(saved('KeyN', 9)).toBe('KeyN');
    expect(saved('KeyM', 10)).toBe('KeyM');
  });
});

describe('#228 keys that do not hurt', () => {
  const V11 = { skill1: 'KeyQ', skill2: 'KeyE', skill3: 'KeyR', skill4: 'KeyF', skill5: 'KeyZ', skill6: 'KeyX', skill7: 'KeyC', buff1: 'Digit1', buff2: 'Digit2', buff3: 'Digit3', lookAtMark: 'Digit4', attack: 'KeyV' };
  const load = (over: Record<string, string> = {}, version = 11) => sanitizeSettings({ version, controls: { clickToMove: true, bindings: { ...V11, ...over } } }).controls;

  it('the old defaults all move, and left click attacks', () => {
    for (const version of [5, 8, 11]) expect(load({}, version).bindings, `v${version}`).toEqual(DEFAULT_BINDINGS);
    expect(load().clickToMove).toBe(false);
    expect(sanitizeSettings({ version: 12, controls: { clickToMove: true } }).controls.clickToMove).toBe(true);
  });

  it('a chosen key stays and nothing is bound twice', () => {
    for (const over of [{ skill7: 'KeyJ' }, { skill1: 'Digit1', buff1: 'KeyQ' }, { swapBuild: 'Digit5' }, { interact: 'KeyF', skill4: 'KeyG' }, { lockOn: 'Mouse3' }] as Array<Record<string, string>>) {
      const { bindings } = load(over);
      for (const [id, code] of Object.entries(over)) expect(bindings[id as keyof typeof bindings], id).toBe(code);
      const used = Object.values(bindings).filter(Boolean);
      expect(new Set(used).size, JSON.stringify(over)).toBe(used.length);
    }
  });
});
