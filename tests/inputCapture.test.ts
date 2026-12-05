import { describe, expect, it } from 'vitest';
import { shouldCaptureKey, type KeyLike } from '../src/core/KeyboardCapture';
import { BindingMap, DEFAULT_BINDINGS, chordOf, findConflicts, keyLabel, parseBinding, rebind, sanitizeBindings } from '../src/core/bindings';

const key = (code: string, mods: Partial<KeyLike> = {}): KeyLike => ({ code, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, ...mods });
const capture = (event: KeyLike, bound = false, dev = false): boolean => shouldCaptureKey(event, { bound, dev });

describe('in-game key capture (#32)', () => {
  it('cancels browser shortcuts the page is allowed to cancel', () => {
    for (const code of ['KeyS', 'KeyD', 'KeyF', 'KeyP', 'KeyR', 'KeyU', 'KeyG', 'KeyH', 'KeyJ', 'KeyO', 'KeyA', 'KeyE', 'KeyK', 'KeyL', 'KeyQ']) {
      expect(capture(key(code, { ctrlKey: true }))).toBe(true);
    }
    expect(capture(key('KeyI', { ctrlKey: true, shiftKey: true }))).toBe(true);
    expect(capture(key('ArrowLeft', { altKey: true }))).toBe(true);
    expect(capture(key('Backspace'))).toBe(true);
    expect(capture(key('Tab'))).toBe(true);
    for (const f of ['F1', 'F3', 'F5', 'F7', 'F10']) expect(capture(key(f))).toBe(true);
  });

  it('leaves F11, devtools in dev, Cmd shortcuts and plain unbound letters alone', () => {
    expect(capture(key('F11'))).toBe(false);
    expect(capture(key('F12'), false, true)).toBe(false);
    expect(capture(key('F12'), false, false)).toBe(true);
    expect(capture(key('KeyW', { metaKey: true }))).toBe(false);
    expect(capture(key('KeyZ'))).toBe(false);
    expect(capture(key('KeyZ'), true)).toBe(true);
  });
});

describe('Ctrl/Alt chord bindings (#32)', () => {
  it('parses, labels and records chords; bare modifiers stay bare', () => {
    expect(parseBinding('Ctrl+Alt+KeyE')).toEqual({ code: 'KeyE', ctrl: true, alt: true });
    expect(chordOf({ code: 'Digit1', ctrlKey: true, altKey: false })).toBe('Ctrl+Digit1');
    expect(chordOf({ code: 'ControlLeft', ctrlKey: true, altKey: false })).toBe('ControlLeft');
    expect(keyLabel('Ctrl+Digit1')).toBe('Ctrl+1');
    expect(keyLabel('Alt+KeyQ')).toBe('Alt+Q');
  });

  it('prefers a chord under its modifier and keeps plain keys working while Ctrl walks', () => {
    const bindings = rebind(DEFAULT_BINDINGS, 'ward', 'Ctrl+KeyQ').bindings;
    const map = new BindingMap(bindings);
    expect(map.action('KeyQ', { ctrlKey: true, altKey: false })).toBe('ward');
    expect(map.action('KeyQ', { ctrlKey: false, altKey: false })).toBeUndefined();
    expect(map.action('Digit1', { ctrlKey: true, altKey: false })).toBe('starfall');
    expect(map.isHeld(new Set(['KeyQ']), 'ward')).toBe(false);
    expect(map.isHeld(new Set(['KeyQ', 'ControlLeft']), 'ward')).toBe(true);
    expect(map.usesCode('ward', 'KeyQ')).toBe(true);
    expect(map.isBoundCode('KeyQ')).toBe(true);
  });

  it('detects chord conflicts exactly and sanitizes bad chords', () => {
    const bindings = rebind(DEFAULT_BINDINGS, 'ward', 'Ctrl+KeyQ').bindings;
    expect(findConflicts(bindings, 'nova', 'Ctrl+KeyQ')).toEqual(['ward']);
    expect(findConflicts(bindings, 'nova', 'KeyQ')).toEqual([]);
    const clean = sanitizeBindings({ ward: 'Ctrl+ControlLeft', nova: 'Alt+F5', mend: 'Alt+KeyH' });
    expect(clean.ward).toBe(DEFAULT_BINDINGS.ward);
    expect(clean.nova).toBe(DEFAULT_BINDINGS.nova);
    expect(clean.mend).toBe('Alt+KeyH');
  });
});
