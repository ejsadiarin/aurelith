/**
 * The anime VRM heroes (#75) are the default; `?rig=classic` plays the older
 * heroes. `?vrm=<path>` swaps in one same-origin `.vrm` for the
 * selected heroes, to review a fresh VRoid Studio export without a build.
 */
function param(name: string): string | null {
  return typeof location === 'undefined' ? null : new URLSearchParams(location.search).get(name);
}

export function vrmRigRequested(): boolean {
  return param('rig') !== 'classic';
}

/** A same-origin `.vrm` path to review, or null. */
export function vrmOverride(): string | null {
  const path = param('vrm');
  if (!path || !/\.vrm$/i.test(path)) return null;
  const url = new URL(path, location.href);
  return url.origin === location.origin ? url.pathname : null;
}
