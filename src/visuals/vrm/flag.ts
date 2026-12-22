/**
 * `?rig=vrm` (#75): the anime VRM heroes, until they reach parity and become
 * the default. `?vrm=<path>` also swaps in one same-origin `.vrm` for the
 * selected heroes, to review a fresh VRoid Studio export without a build.
 */
function param(name: string): string | null {
  return typeof location === 'undefined' ? null : new URLSearchParams(location.search).get(name);
}

export function vrmRigRequested(): boolean {
  return param('rig') === 'vrm' || param('vrm') !== null;
}

/** A same-origin `.vrm` path to review, or null. */
export function vrmOverride(): string | null {
  const path = param('vrm');
  if (!path || !/\.vrm$/i.test(path)) return null;
  const url = new URL(path, location.href);
  return url.origin === location.origin ? url.pathname : null;
}
