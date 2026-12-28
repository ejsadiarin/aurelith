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
    const bindings = rebind(DEFAULT_BINDINGS, 'buff1', 'Ctrl+Digit1').bindings;
    const map = new BindingMap(bindings);
    expect(map.action('Digit1', { ctrlKey: true, altKey: false })).toBe('buff1');
    expect(map.action('Digit1', { ctrlKey: false, altKey: false })).toBe('skill4');
    expect(map.action('KeyQ', { ctrlKey: true, altKey: false })).toBe('skill1');
    expect(map.isHeld(new Set(['Digit1']), 'buff1')).toBe(false);
    expect(map.isHeld(new Set(['Digit1', 'ControlLeft']), 'buff1')).toBe(true);
    expect(map.usesCode('buff1', 'Digit1')).toBe(true);
    expect(map.isBoundCode('Digit1')).toBe(true);
  });

  it('detects chord conflicts exactly and sanitizes bad chords', () => {
    const bindings = rebind(DEFAULT_BINDINGS, 'buff1', 'Ctrl+Digit1').bindings;
    expect(findConflicts(bindings, 'buff2', 'Ctrl+Digit1')).toEqual(['buff1']);
    expect(findConflicts(bindings, 'buff2', 'Digit1')).toEqual(['skill4']);
    const clean = sanitizeBindings({ buff1: 'Ctrl+ControlLeft', buff2: 'Alt+F5', buff3: 'Alt+KeyH' });
    expect(clean.buff1).toBe(DEFAULT_BINDINGS.buff1);
    expect(clean.buff2).toBe(DEFAULT_BINDINGS.buff2);
    expect(clean.buff3).toBe('Alt+KeyH');
  });
});
