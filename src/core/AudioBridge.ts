import * as THREE from 'three';
import type { AudioDirector } from '../audio/Audio';
import { CUES, resolveCue } from '../audio/cues';
import type { CombatEventMap, TypedEventBus } from './events';

/**
 * Combat bus → audio cues (#17). Casts play the cue's release layer at the
 * hero; hits play its impact layer (+tail, ducking, impact silence) at the
 * contact point through a panner; kills, world damage and enemy windup tells
 * are positional too. The listener follows the camera every frame.
 */
export interface AudioBridgeHost {
  readonly audio: AudioDirector;
  readonly events: TypedEventBus<CombatEventMap>;
  readonly camera: THREE.PerspectiveCamera;
  readonly playerPos: THREE.Vector3;
  /** #128: what the place around the listener sounds of. */
  surroundings(): Parameters<AudioDirector['surroundings']>[0];
  classId(): string;
  /** The weapon in hand (#108): basic attacks sound like it. Without one, like the class. */
  weapon?(): string | undefined;
  /** Charge ratio of the last released charged art (consumed by its cast). */
  takeChargeRatio(): number;
}

/** Minimum spacing (ms) between two impact cues of the same source (multi-hit arts). */
const HIT_SPACING = 70;

const _fwd = new THREE.Vector3();
const _up = new THREE.Vector3();
const _cam = { at: { x: 0, y: 0, z: 0 }, forward: { x: 0, y: 0, z: -1 }, up: { x: 0, y: 1, z: 0 } };

export class AudioBridge {
  private readonly lastHit = new Map<string, number>();
  private readonly lastCharge = new Map<string, number>();
  private readonly offs: (() => void)[] = [];
  private lastTell = 0;
  private frame = 0;

  constructor(private readonly host: AudioBridgeHost) {
    const { events, audio } = host;
    const hand = (): string => {
      const weapon = host.weapon?.();
      return weapon && CUES[`basic:${weapon}`] ? weapon : host.classId();
    };
    this.offs.push(
      events.on('cast', (e) => {
        if (e.source !== 'player') return;
        const charge = e.id === 'zoltraak' || e.id === 'thunder' || e.id === 'moonfang' ? host.takeChargeRatio() : 0;
        const id = resolveCue(e.id, hand(), charge);
        if (!id) return;
        this.lastCharge.set(e.id, charge);
        audio.cue(id, { at: host.playerPos, part: 'release' });
      }),
      events.on('hit', (e) => {
        const now = performance.now();
        const key = e.source;
        if (now - (this.lastHit.get(key) ?? -1e9) < HIT_SPACING) return;
        this.lastHit.set(key, now);
        const id = resolveCue(e.source, hand(), this.lastCharge.get(e.source) ?? 0) ?? 'enemy:hit';
        audio.cue(id, { at: e.point, part: 'impact' });
      }),
      events.on('kill', (e) => {
        audio.cue('enemy:death', { at: e.target.pos });
      }),
      events.on('worldDamage', (e) => {
        if (e.kind === 'cut') return; // the Cleave cue covers the cut itself
        audio.cue(e.kind === 'prop' ? 'destroy:wood' : 'destroy:stone', { at: e.point, gain: Math.min(1.2, 0.5 + e.radius * 0.12) });
      }),
    );
  }

  /** An enemy begins a windup: the readability tell, positional, rate-limited. */
  tell(at: THREE.Vector3): void {
    const now = performance.now();
    if (now - this.lastTell < 120) return;
    this.lastTell = now;
    this.host.audio.cue('enemy:tell', { at });
  }

  update(): void {
    const cam = this.host.camera;
    cam.getWorldDirection(_fwd);
    _up.set(0, 1, 0).applyQuaternion(cam.quaternion);
    _cam.at.x = cam.position.x;
    _cam.at.y = cam.position.y;
    _cam.at.z = cam.position.z;
    _cam.forward.x = _fwd.x;
    _cam.forward.y = _fwd.y;
    _cam.forward.z = _fwd.z;
    _cam.up.x = _up.x;
    _cam.up.y = _up.y;
    _cam.up.z = _up.z;
    this.host.audio.update(_cam);
    if (++this.frame % 12 === 0) this.host.audio.surroundings(this.host.surroundings());
  }

  dispose(): void {
    for (const off of this.offs) off();
    this.offs.length = 0;
  }
}
