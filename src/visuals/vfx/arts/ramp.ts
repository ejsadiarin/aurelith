import * as THREE from 'three';

/** A three-stop ramp derived from one school colour (reused struct, no allocation). */
export interface Ramp {
  core: number;
  mid: number;
  edge: number;
}

const _c = new THREE.Color();
const _w = new THREE.Color(0xffffff);
const _hsl = { h: 0, s: 0, l: 0 };
const _ramp: Ramp = { core: 0xffffff, mid: 0xffffff, edge: 0xffffff };

export function rampOf(color: number): Ramp {
  _c.setHex(color);
  _ramp.mid = _c.getHex();
  _c.lerp(_w, 0.72);
  _ramp.core = _c.getHex();
  _c.setHex(color).getHSL(_hsl);
  _c.setHSL((_hsl.h + 0.97) % 1, Math.min(1, _hsl.s * 1.1 + 0.05), _hsl.l * 0.55);
  _ramp.edge = _c.getHex();
  return _ramp;
}
