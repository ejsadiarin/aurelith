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
      controls: { fov: 200, bindings: { starfall: 'Escape', nova: 'KeyG' } },
    });
    expect(s.graphics.renderScale).toBe(1);
    expect(s.graphics.shadows).toBe(defaultSettings().graphics.shadows);
    expect(s.graphics.fpsCap).toBe(0);
    expect(s.audio.master).toBe(0);
    expect(s.controls.fov).toBe(90);
    // Reserved keys are refused; valid ones kept.
    expect(s.controls.bindings.starfall).toBe('Digit1');
    expect(s.controls.bindings.nova).toBe('KeyG');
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
  it('rebinding Starfall to G updates the lookup', () => {
    const { bindings, swapped } = rebind(DEFAULT_BINDINGS, 'starfall', 'KeyG');
    expect(swapped).toEqual([]);
    const map = new BindingMap(bindings);
    expect(map.action('KeyG')).toBe('starfall');
    expect(map.action('Digit1')).toBeUndefined();
    // Tidal forms keep their own context: Digit1 is still form one.
    expect(map.tidalForm('Digit1')).toBe(0);
  });

  it('swaps on a clash within a context', () => {
    const { bindings, swapped } = rebind(DEFAULT_BINDINGS, 'starfall', 'Digit2');
    expect(swapped).toEqual(['nova']);
    expect(bindings.nova).toBe('Digit1');
    expect(bindings.starfall).toBe('Digit2');
  });

  it('lets Tidal forms share the number row but not movement keys', () => {
    expect(findConflicts(DEFAULT_BINDINGS, 'tidal0', 'Digit5')).toEqual(['tidal4']);
    expect(findConflicts(DEFAULT_BINDINGS, 'tidal0', 'KeyW')).toEqual(['moveForward']);
    expect(findConflicts(DEFAULT_BINDINGS, 'starfall', 'Digit1')).toEqual([]);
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
    expect(sanitizeSettings(v1).version).toBe(2);
    const quick = { ...v1, controls: { ...v1.controls, castMode: 'quick' } };
    expect(sanitizeSettings(quick).controls.castMode).toBe('quick');
    const v2 = { ...defaultSettings(), controls: { ...defaultSettings().controls, castMode: 'skillshot' } };
    expect(sanitizeSettings(v2).controls.castMode).toBe('skillshot');
  });
});
