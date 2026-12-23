import { describe, expect, it } from 'vitest';
import { firstAlongShot } from '../src/combat/freeShot';
import { BindingMap, DEFAULT_BINDINGS, rebind } from '../src/core/bindings';
import { SettingsStore, sanitizeSettings } from '../src/core/settings';

/** The bindings a settings v5 save held: V on lock-on and no attack. */
const v5 = (change: Record<string, string> = {}): Record<string, string> => {
  const bindings: Record<string, string> = { ...DEFAULT_BINDINGS, lockOn: 'KeyV', ...change };
  delete bindings.attack;
  return bindings;
};
const migrate = (bindings: Record<string, string>, version = 5) => sanitizeSettings({ version, controls: { bindings } }).controls.bindings;

describe('#69: V attacks, lock-on leaves it', () => {
  it('moves the old default', () => {
    const out = migrate(v5());
    expect(out.attack).toBe('KeyV');
    expect(out.lockOn).toBe('');
  });

  it('keeps a lock-on key the player chose', () => {
    const out = migrate(v5({ lockOn: 'KeyJ' }));
    expect(out.lockOn).toBe('KeyJ');
    expect(out.attack).toBe('KeyV');
  });

  it('leaves what the player put on V and gives the attack a spare key', () => {
    const out = migrate(v5({ lockOn: 'KeyJ', skills: 'KeyV' }));
    expect(out.skills).toBe('KeyV');
    expect(out.attack).not.toBe('KeyV');
    expect(Object.values(out).filter((code) => code === out.attack)).toHaveLength(1);
  });

  it('carries over from the older layouts', () => {
    for (const version of [2, 4]) {
      const out = migrate(v5(), version);
      expect([out.attack, out.lockOn], `v${version}`).toEqual(['KeyV', '']);
    }
  });

  it('keeps a v6 choice', () => {
    const out = migrate({ ...DEFAULT_BINDINGS, attack: 'KeyJ', lockOn: 'KeyV' }, 6);
    expect([out.attack, out.lockOn]).toEqual(['KeyJ', 'KeyV']);
  });

  it('gives an action a spare key when lock-on, which has none, takes its key', () => {
    const { bindings } = rebind(DEFAULT_BINDINGS, 'lockOn', 'KeyK');
    expect(bindings.skills).not.toBe('');
    expect(bindings.skills).not.toBe('KeyK');
  });

  it('#103: a saved Tab lock no longer locks; a chosen key stays', () => {
    const old = migrate({ ...DEFAULT_BINDINGS, lockOn: 'Tab' }, 7);
    expect(old.lockOn).toBe('');
    expect(new BindingMap(old).action('Tab')).toBeUndefined();
    const mine = migrate({ ...DEFAULT_BINDINGS, lockOn: 'KeyJ' }, 7);
    expect(new BindingMap(mine).action('KeyJ')).toBe('lockOn');
  });

  it('says where the attack went once', () => {
    const store = new Map([['aurelith.settings.v1', JSON.stringify({ version: 5, controls: { bindings: v5({ skills: 'KeyV' }) } })]]);
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    const first = new SettingsStore(storage);
    expect(first.takeMovedAttackKey()).toBe(first.get().controls.bindings.attack);
    expect(first.takeMovedAttackKey()).toBeNull();
    expect(new SettingsStore(storage).takeMovedAttackKey()).toBeNull();
  });
});

describe('#69: a shot at nothing marked', () => {
  const body = (x: number, z: number, y = 0) => ({ alive: true, pos: { x, y, z }, radius: 0.5, model: { height: 2 } });
  const from = { x: 0, y: 1.2, z: 0 };
  const ahead = { x: 0, y: 0, z: -1 };

  it('meets the first body on its way', () => {
    const near = body(0.3, -4);
    const met = firstAlongShot([body(0, -8), near], from, ahead, 13);
    expect(met?.enemy).toBe(near);
    expect(met?.distance).toBeGreaterThan(3);
    expect(met?.distance).toBeLessThan(4);
  });

  it('passes beside, over and short of a body', () => {
    expect(firstAlongShot([body(2, -4)], from, ahead, 13)).toBeNull();
    expect(firstAlongShot([body(0, -4, 6)], from, ahead, 13)).toBeNull();
    expect(firstAlongShot([body(0, -14)], from, ahead, 13)).toBeNull();
    expect(firstAlongShot([body(0, 4)], from, ahead, 13)).toBeNull();
  });
});
