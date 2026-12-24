/**
 * The living face (#75): blinking, expressions and gaze. Runs after the pose
 * is final and before the spring bones.
 */
import * as THREE from 'three';
import type { VRM } from '@pixiv/three-vrm';
import { clamp, damp, hash01 } from '../characters/ProceduralKit';

/** What the body is doing, for the face. */
export type Mood = 'calm' | 'focus' | 'strike' | 'hurt' | 'dead' | 'victory' | 'tender';

/** Expression weights per mood (three-vrm preset names; VRM 0.x names are mapped by the loader). */
const LOOKS: Record<Mood, Readonly<Record<string, number>>> = {
  // A face at rest is never blank: the corners of the mouth are up.
  calm: { relaxed: 0.3 },
  focus: { angry: 0.4 },
  strike: { angry: 0.75, aa: 0.38 },
  hurt: { sad: 0.55, blink: 0.55, ih: 0.35 },
  dead: { blink: 1 },
  victory: { happy: 0.7 },
  tender: { happy: 0.42, relaxed: 0.45 },
};
/** Colour in the cheeks. */
const FLUSH: Record<Mood, number> = { calm: 0.3, focus: 0.22, strike: 0.4, hurt: 0.45, dead: 0, victory: 0.75, tender: 1 };
const CHANNELS = ['happy', 'relaxed', 'angry', 'sad', 'aa', 'ih', 'blink'] as const;
type Channel = (typeof CHANNELS)[number];

/** How fast a mood arrives, 1/s: blows land on the face at once, calm returns slowly. */
const ATTACK: Record<Mood, number> = { calm: 5, focus: 9, strike: 26, hurt: 30, dead: 4, victory: 4, tender: 3 };

const BLINK_CLOSE = 0.06;
const BLINK_OPEN = 0.13;
/** Eye travel limits, degrees of look direction. */
const MAX_YAW = 32;
const MAX_PITCH = 18;
/** Eye contact with the camera inside this cone and range. */
const CONTACT_COS = Math.cos((52 * Math.PI) / 180);
const CONTACT_RANGE = 9;

const _head = new THREE.Vector3();
const _to = new THREE.Vector3();
const _front = new THREE.Vector3();

export class VrmFace {
  private readonly level: Record<Channel, number> = { happy: 0, relaxed: 0, angry: 0, sad: 0, aa: 0, ih: 0, blink: 0 };
  private blinkIn = 1.6;
  private blinkT = -1;
  private glanceIn = 1;
  private yaw = 0;
  private pitch = 0;
  private glanceYaw = 0;
  private glancePitch = 0;
  private seed = 1;
  private mood: Mood = 'calm';

  constructor(private readonly vrm: VRM, private readonly blush: { value: number } = { value: 0 }) {
    if (vrm.lookAt) vrm.lookAt.autoUpdate = false;
  }

  /** Mood and the main expression weights (debug API). */
  get debug(): Record<string, number | string> {
    const blink = this.vrm.expressionManager?.getValue('blink') ?? 0;
    return { mood: this.mood, ...this.level, blink, yaw: this.yaw, pitch: this.pitch };
  }

  private random(): number {
    this.seed += 1;
    return hash01(this.seed);
  }

  /** `eye`: the camera's world position, or null when nothing has rendered yet. */
  update(dt: number, mood: Mood, eye: THREE.Vector3 | null): void {
    this.mood = mood;
    this.blush.value = damp(this.blush.value, FLUSH[mood], 2.2, dt);
    this.express(dt, mood);
    this.look(dt, mood, eye);
  }

  private express(dt: number, mood: Mood): void {
    const manager = this.vrm.expressionManager;
    if (!manager) return;
    for (const channel of CHANNELS) {
      this.level[channel] = damp(this.level[channel], LOOKS[mood][channel] ?? 0, ATTACK[mood], dt);
    }
    // Blink every 2–6 s, now and then twice in a row.
    let lid = 0;
    if (this.blinkT >= 0) {
      this.blinkT += dt;
      lid = this.blinkT < BLINK_CLOSE ? this.blinkT / BLINK_CLOSE : 1 - (this.blinkT - BLINK_CLOSE) / BLINK_OPEN;
      if (this.blinkT > BLINK_CLOSE + BLINK_OPEN) {
        this.blinkT = -1;
        this.blinkIn = this.random() < 0.18 ? 0.12 : 2 + this.random() * 4;
        lid = 0;
      }
    } else if (mood !== 'dead') {
      this.blinkIn -= dt;
      if (this.blinkIn <= 0) this.blinkT = 0;
    }
    // Smiling and wincing already narrow the eyes: don't close them past shut.
    const narrowed = clamp(1 - this.level.happy - this.level.angry * 0.3, 0, 1);
    for (const channel of CHANNELS) {
      if (channel !== 'blink') manager.setValue(channel, this.level[channel]);
    }
    manager.setValue('blink', clamp(Math.max(this.level.blink, lid), 0, 1) * narrowed);
    manager.update();
  }

  private look(dt: number, mood: Mood, eye: THREE.Vector3 | null): void {
    const lookAt = this.vrm.lookAt;
    if (!lookAt) return;
    this.glanceIn -= dt;
    if (this.glanceIn <= 0) {
      // Small saccades: mostly ahead, sometimes a glance aside.
      const wide = this.random() < 0.22;
      this.glanceIn = wide ? 0.5 + this.random() * 0.5 : 0.8 + this.random() * 2;
      this.glanceYaw = (this.random() - 0.5) * (wide ? 34 : 6);
      this.glancePitch = (this.random() - 0.5) * (wide ? 10 : 4);
    }
    let yaw = this.glanceYaw;
    let pitch = this.glancePitch;
    if (mood !== 'calm' && mood !== 'tender') yaw = pitch = 0;
    if (eye) {
      lookAt.getLookAtWorldPosition(_head);
      lookAt.getLookAtWorldDirection(_front);
      _to.copy(eye).sub(_head);
      const distance = _to.length();
      if (distance > 0.05 && distance < CONTACT_RANGE && _to.divideScalar(distance).dot(_front) > CONTACT_COS) {
        lookAt.lookAt(eye);
        yaw = lookAt.yaw + this.glanceYaw * 0.12;
        pitch = lookAt.pitch + this.glancePitch * 0.12;
      }
    }
    // Eyes jump: nearly instant, but never a one-frame snap.
    this.yaw = damp(this.yaw, clamp(yaw, -MAX_YAW, MAX_YAW), 28, dt);
    this.pitch = damp(this.pitch, clamp(pitch, -MAX_PITCH, MAX_PITCH), 28, dt);
    lookAt.yaw = this.yaw;
    lookAt.pitch = this.pitch;
    lookAt.update(dt);
  }
}
