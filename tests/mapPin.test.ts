import { describe, expect, it } from 'vitest';
import { distanceText, onEdge, readPin } from '../src/ui/map/pin';
import { PLACES } from '../src/ui/map/places';

describe('the pin on the map (#253)', () => {
  it('reads back only what is a pin', () => {
    expect(readPin('{"x":3,"z":-4,"name":"Emberwick"}')).toEqual({ x: 3, z: -4, name: 'Emberwick' });
    for (const bad of [null, '', 'x', '{}', '{"x":"3","z":1}', 'null']) expect(readPin(bad)).toBeNull();
  });

  it('says the way in steps of five metres', () => {
    expect([distanceText(2), distanceText(143), distanceText(1240)]).toEqual(['0 m', '145 m', '1.2 km']);
  });

  it('stands on the spot in view, and on the edge toward it when not', () => {
    expect(onEdge(100, -50, false, 400, 200)).toEqual({ x: 100, y: -50, out: false });
    const right = onEdge(4000, 0, false, 400, 200);
    expect([right.x, right.out]).toEqual([400, true]);
    // Straight behind: at the foot of the picture.
    const back = onEdge(0, 0, true, 400, 200);
    expect([Math.round(Math.abs(back.x)), Math.round(back.y), back.out]).toEqual([0, 200, true]);
  });

  it('takes the hero to the towns, near the place itself', () => {
    const towns = PLACES.filter((p) => p.travel);
    expect(towns.map((p) => p.id).sort()).toEqual(['emberwick', 'highbell', 'lastlight']);
    for (const { x, z, travel } of towns) expect(Math.hypot(travel!.x - x, travel!.z - z)).toBeLessThan(90);
  });
});
