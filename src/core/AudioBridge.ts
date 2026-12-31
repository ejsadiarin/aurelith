import * as THREE from 'three';
import type { AudioDirector } from '../audio/Audio';
import { CUES, resolveCue } from '../audio/cues';
import { DRAGON_NEAR, dragonGain, type DragonSays } from '../audio/spatial';
import { bodyCue, bodyOf, HARD_BODIES, touchOf } from '../audio/matter';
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
  /** #265: the white dragon of Caldrath, once it is there; it tells what it does. */
  dragon?(): { onSound: ((says: DragonSays, strength: number, at: THREE.Vector3) => void) | null; state(): { asleep: number } } | null;
  /** Charge ratio of the last released charged art (consumed by its cast). */
  takeChargeRatio(): number;
}

/** Minimum spacing (ms) between two impact cues of the same source (multi-hit arts). */
const HIT_SPACING = 70;
/** And between two things of the same matter breaking: a trench is one long tearing, not a drum roll. */
const BREAK_SPACING = 170;
/** Beams that pour: their one sound covers the blows they land and the ground they open, for this long (ms). */
const POURS: Readonly<Record<string, number>> = { zolgrand: 2300 };
/** What leaves the hand after a wind-up: heard when it does, not at the press. */
const SHOTS = new Set(['mage', 'ranger', 'staff', 'wand', 'runehands', 'bow']);

const _fwd = new THREE.Vector3();
const _up = new THREE.Vector3();
const _cam = { at: { x: 0, y: 0, z: 0 }, forward: { x: 0, y: 0, z: -1 }, up: { x: 0, y: 1, z: 0 } };

export class AudioBridge {
  private readonly lastHit = new Map<string, number>();
  private lastStrong = -1e9;
  private readonly lastCharge = new Map<string, number>();
  private readonly offs: (() => void)[] = [];
  private pourUntil = -1e9;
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
        if (POURS[e.id]) this.pourUntil = performance.now() + POURS[e.id];
        if (e.id === 'basic' && SHOTS.has(hand())) audio.holdShot(id, host.playerPos);
        else audio.cue(id, { at: host.playerPos, part: 'release' });
      }),
      events.on('hit', (e) => {
        const now = performance.now();
        const key = e.source;
        if (POURS[key] && now < this.pourUntil) return;
        const own = resolveCue(e.source, hand(), this.lastCharge.get(e.source) ?? 0);
        const id = own ?? 'enemy:hit';
        // A critical, a killing or a cratering blow of the weapon itself: the same hit with more behind it.
        const strong = e.source === 'basic' && (e.crit || e.target?.alive === false || (e.weight === 'heavy' && hand() !== 'greataxe'));
        // One swing through several enemies is one sound; only a strong blow among them speaks as well.
        if (now - (this.lastHit.get(key) ?? -1e9) < HIT_SPACING && !(strong && now - this.lastStrong >= HIT_SPACING)) return;
        this.lastHit.set(key, now);
        // A skill lands with its own element; a weapon's blow sounds of the body it goes into (#153).
        const body = e.source === 'basic' || !own ? bodyOf(e.target) : null;
        // Plate and stone are not cut: they are what is heard, the blade behind them.
        const gain = body && HARD_BODIES.has(body) ? 0.4 : 1;
        if (strong) {
          this.lastStrong = now;
          audio.cue(`${id}:strong`, { at: e.point, gain });
        } else if (own) audio.cue(id, { at: e.point, part: 'impact', gain });
        else audio.cue(id, { at: e.point, gain });
        if (body) audio.cue(bodyCue(body, hand(), strong), { at: e.point });
      }),
      events.on('meet', (e) => {
        audio.cue(`strike:${e.matter}:${touchOf(hand())}`, { at: e.point, gain: e.under ? 0.5 : 1 });
      }),
      events.on('land', (e) => {
        const id = resolveCue(e.source, hand(), this.lastCharge.get(e.source) ?? 0);
        const now = performance.now();
        if (!id || now - (this.lastHit.get(e.source) ?? -1e9) < HIT_SPACING) return;
        this.lastHit.set(e.source, now);
        audio.cue(id, { at: e.point, part: 'impact' });
      }),
      events.on('kill', (e) => {
        audio.cue('enemy:death', { at: e.target.pos });
      }),
      events.on('worldDamage', (e) => {
        if (e.kind === 'cut') return; // the Cleave cue covers the cut itself
        const id = `destroy:${e.matter ?? (e.kind === 'prop' ? 'wood' : 'stone')}`;
        // Three bays of a wall going at once are one crash.
        const now = performance.now();
        if (now < this.pourUntil) return;
        if (now - (this.lastHit.get(id) ?? -1e9) < BREAK_SPACING) return;
        this.lastHit.set(id, now);
        audio.cue(id, { at: e.point, gain: Math.min(1.2, 0.5 + e.radius * 0.12) });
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

  /** The dragon's breath, wings, claws and call, from where it is; nothing for whoever is too far. */
  private readonly dragonSays = (says: DragonSays, strength: number, at: THREE.Vector3): void => {
    const far = at.distanceTo(this.host.camera.position);
    if (far < DRAGON_NEAR) this.host.audio.loadPlace();
    const gain = strength * dragonGain(says, far);
    if (gain <= 0) return;
    const deep = (says === 'in' || says === 'out') && this.host.dragon!()!.state().asleep > 0.5;
    this.host.audio.cue(`dragon:${says}${deep ? ':asleep' : ''}`, { at, gain, aside: true });
  };

  update(): void {
    this.listen();
    if (++this.frame % 12 === 0) {
      this.host.audio.surroundings(this.host.surroundings());
      const dragon = this.host.dragon?.();
      if (dragon && !dragon.onSound) dragon.onSound = this.dragonSays;
    }
  }

  /** The ears go where the camera goes: every mode with a moving camera needs this, or its sounds stay behind. */
  listen(): void {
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
  }

  dispose(): void {
    for (const off of this.offs) off();
    this.offs.length = 0;
  }
}
