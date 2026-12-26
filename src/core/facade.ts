/**
 * #82: another's service with a few things of one's own: everything not in
 * `own` goes to `target` itself, bound to it, so its state stays in one place.
 */
export function facade<T extends object>(target: T, own: Partial<Record<keyof T, unknown>>): T {
  const bound = new Map<PropertyKey, unknown>();
  return new Proxy(target, {
    get(real, key) {
      if (key in own) return own[key as keyof T];
      const value: unknown = Reflect.get(real, key, real);
      if (typeof value !== 'function') return value;
      let method = bound.get(key);
      if (!method) {
        method = (value as (...args: unknown[]) => unknown).bind(real);
        bound.set(key, method);
      }
      return method;
    },
    set: (real, key, value) => Reflect.set(real, key, value, real),
  });
}

const nothing = (): undefined => undefined;

/** Something that takes every call and does nothing, but for what is in `own`. */
export function silent<T extends object>(own: Partial<Record<keyof T, unknown>>): T {
  return new Proxy({} as T, { get: (_, key) => (key in own ? own[key as keyof T] : nothing) });
}
