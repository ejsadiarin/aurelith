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
  it('rebinding skill slot 1 to J updates the lookup', () => {
    const { bindings, swapped } = rebind(DEFAULT_BINDINGS, 'skill1', 'KeyJ');
    expect(swapped).toEqual([]);
    const map = new BindingMap(bindings);
    expect(map.action('KeyJ')).toBe('skill1');
    expect(map.action('KeyQ')).toBeUndefined();
    // Tidal forms keep their own context: Q is still form one.
    expect(map.tidalForm('KeyQ')).toBe(0);
  });

  it('swaps on a clash within a context', () => {
    const { bindings, swapped } = rebind(DEFAULT_BINDINGS, 'buff1', 'Digit2');
    expect(swapped).toEqual(['buff2']);
    expect(bindings.buff2).toBe('Digit1');
    expect(bindings.buff1).toBe('Digit2');
  });

  it('lets Tidal forms share the skill keys but not movement keys', () => {
    expect(findConflicts(DEFAULT_BINDINGS, 'tidal0', 'KeyZ')).toEqual(['tidal4']);
    expect(findConflicts(DEFAULT_BINDINGS, 'tidal0', 'KeyW')).toEqual(['moveForward']);
    expect(findConflicts(DEFAULT_BINDINGS, 'skill1', 'KeyQ')).toEqual([]);
    // #63: forms 8–11 sit on 1–4.
    expect(findConflicts(DEFAULT_BINDINGS, 'tidal0', 'Digit4')).toEqual(['tidal10']);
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
    expect(sanitizeSettings(v1).version).toBe(7);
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
    expect(v2.version).toBe(7);
  });
});

describe('#63 Tidal keys', () => {
  it('forms on Q E R F Z X C 1 2 3 4, release on 5', async () => {
    const { TIDAL_ACTIONS, TIDAL_RELEASE } = await import('../src/core/bindings');
    expect(TIDAL_ACTIONS.map((id) => DEFAULT_BINDINGS[id])).toEqual(['KeyQ', 'KeyE', 'KeyR', 'KeyF', 'KeyZ', 'KeyX', 'KeyC', 'Digit1', 'Digit2', 'Digit3', 'Digit4']);
    expect(DEFAULT_BINDINGS.tidalRelease).toBe('Digit5');
    const map = new BindingMap(DEFAULT_BINDINGS);
    expect(map.tidalForm('Digit4')).toBe(10);
    expect(map.tidalForm('Digit5')).toBe(TIDAL_RELEASE);
    expect(map.action('Digit1')).toBe('buff1');
  });

  it('Parry keeps its bar key in the stance and the form it displaces moves to 6', async () => {
    const { TIDAL_RELEASE } = await import('../src/core/bindings');
    const map = new BindingMap(DEFAULT_BINDINGS);
    // Katana: Parry on Z (skill 5), where the fifth form sits.
    expect(map.stanceKey('KeyZ', 'skill5')).toBeUndefined();
    expect(map.stanceKey('Digit6', 'skill5')).toBe(4);
    expect(map.stanceKey('KeyX', 'skill5')).toBe(5);
    expect(map.stanceKey('Digit5', 'skill5')).toBe(TIDAL_RELEASE);
    // No Parry on the bar: every form where it was, 6 does nothing.
    expect(map.stanceKey('KeyZ', null)).toBe(4);
    expect(map.stanceKey('Digit6', null)).toBeUndefined();
    // Parry on a key no form uses: nothing to displace.
    const own = new BindingMap({ ...DEFAULT_BINDINGS, skill5: 'KeyU' });
    expect(own.stanceKey('KeyU', 'skill5')).toBeUndefined();
    expect(own.stanceKey('KeyZ', 'skill5')).toBe(4);
    expect(own.stanceKey('Digit6', 'skill5')).toBeUndefined();
    // Parry on the release key: the spare key releases.
    const five = new BindingMap({ ...DEFAULT_BINDINGS, skill5: 'Digit5' });
    expect(five.stanceKey('Digit6', 'skill5')).toBe(TIDAL_RELEASE);
  });

  it('v3 settings on the old defaults move; custom keys stay; nothing doubles up', async () => {
    const { ACTIONS, findConflicts: conflicts } = await import('../src/core/bindings');
    const old = { ...DEFAULT_BINDINGS, tidal7: 'Digit5', tidal8: 'Digit6', tidal9: 'Digit7', tidal10: 'Digit8', parry: 'Digit4' } as Record<string, string>;
    delete old.tidalRelease;
    const moved = sanitizeSettings({ version: 3, controls: { bindings: old } }).controls;
    expect(moved.bindings).toEqual(DEFAULT_BINDINGS);
    expect(moved.parryNotice).toBe('');
    const custom = sanitizeSettings({ version: 3, controls: { bindings: { ...old, parry: 'KeyJ', tidal8: 'Numpad2' } } }).controls.bindings;
    expect(custom.tidal8).toBe('Numpad2');
    expect(custom.tidal7).toBe('Digit1');
    for (const a of ACTIONS) expect(conflicts(custom, a.id, custom[a.id]), a.id).toEqual([]);
  });
});

describe('#97 the parry key goes; right click is the camera', () => {
  const at = (version: number, over: Record<string, string>) =>
    sanitizeSettings({ version, controls: { bindings: { ...DEFAULT_BINDINGS, ...over } } });

  it('the default parry on the right button just disappears', () => {
    const s = at(5, { parry: 'Mouse2' });
    expect(s.version).toBe(7);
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
  it('flight is on backquote; v4 settings still on H move, a custom key stays', () => {
    expect(DEFAULT_BINDINGS.flight).toBe('Backquote');
    expect(keyLabel('Backquote')).toBe('`');
    const v4 = sanitizeSettings({ version: 4, controls: { bindings: { ...DEFAULT_BINDINGS, flight: 'KeyH' } } });
    expect(v4.controls.bindings.flight).toBe('Backquote');
    expect(v4.version).toBe(7);
    const custom = sanitizeSettings({ version: 4, controls: { bindings: { ...DEFAULT_BINDINGS, flight: 'KeyU' } } });
    expect(custom.controls.bindings.flight).toBe('KeyU');
    // v3 saves take both moves (Tidal and flight).
    const v3 = sanitizeSettings({ version: 3, controls: { bindings: { ...DEFAULT_BINDINGS, flight: 'KeyH', parry: 'Digit4', tidal10: 'Digit8' } } });
    expect(v3.controls.bindings).toEqual(DEFAULT_BINDINGS);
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
});
