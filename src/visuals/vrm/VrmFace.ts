/**
 * The living face (#75): blinking, expressions and gaze. Runs after the pose
 * is final and before the spring bones.
 */
import * as THREE from 'three';
import type { VRM } from '@pixiv/three-vrm';
import { clamp, damp, hash01 } from '../characters/ProceduralKit';

/** What the body is doing, for the face. */
export type Mood = 'calm' | 'focus' | 'strike' | 'hurt' | 'dead' | 'victory' | 'tender' | 'laugh' | 'shy' | 'surprise' | 'happy' | 'sad' | 'angry' | 'asleep';

/** Expression weights per mood (three-vrm preset names; VRM 0.x names are mapped by the loader). */
const LOOKS: Record<Mood, Readonly<Record<string, number>>> = {
  // A face at rest is never blank: the corners of the mouth are up.
  calm: { relaxed: 0.3 },
  focus: { angry: 0.4 },
  strike: { angry: 0.75, aa: 0.38 },
  hurt: { sad: 0.6, blink: 0.72, ih: 0.3 },
  dead: { blink: 1 },
  // Smiling eyes stay open: half of a laugh looks sleepy.
  victory: { relaxed: 0.8, Surprised: 0.06 },
  tender: { relaxed: 0.65 },
  laugh: { happy: 0.85, Surprised: 0.2 },
  // Looked at from very near: eyes aside, a small smile.
  shy: { relaxed: 0.5, sad: 0.16, blink: 0.18 },
  surprise: { Surprised: 0.62, oh: 0.1 },
  // Put on by hand (#207): eyes open, mouth shut.
  happy: { relaxed: 1, Surprised: 0.14 },
  sad: { sad: 0.8, Surprised: 0.08 },
  angry: { angry: 0.62 },
  asleep: { blink: 1, relaxed: 0.4 },
};
/** Colour in the cheeks. */
const FLUSH: Record<Mood, number> = { calm: 0.3, focus: 0.22, strike: 0.4, hurt: 0.45, dead: 0, victory: 0.75, tender: 1, laugh: 0.9, shy: 1.5, surprise: 0.35, happy: 0.75, sad: 0.4, angry: 0.5, asleep: 0.6 };
const CHANNELS = ['happy', 'relaxed', 'angry', 'sad', 'aa', 'ih', 'oh', 'Surprised', 'blink'] as const;
type Channel = (typeof CHANNELS)[number];

/** How fast a mood arrives, 1/s: blows land on the face at once, calm returns slowly. */
const ATTACK: Record<Mood, number> = { calm: 5, focus: 9, strike: 26, hurt: 30, dead: 4, victory: 4, tender: 3, laugh: 9, shy: 2.6, surprise: 24, happy: 4, sad: 3, angry: 8, asleep: 1.6 };

/** Someone looks from nearer than this (m), this long (s): shy for a while, then used to it. */
const SHY_RANGE = 1.15;
const SHY_AFTER = 3.2;
const SHY_FOR = 4.2;
const SHY_REST = 14;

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

/** How a face laughs: how far the mouth opens, and how much the lids close beyond what its smile does. */
export interface Laughter {
  mouth: number;
  squint: number;
}

export class VrmFace {
  private readonly level: Record<Channel, number> = { happy: 0, relaxed: 0, angry: 0, sad: 0, aa: 0, ih: 0, oh: 0, Surprised: 0, blink: 0 };
  private stared = 0;
  private shyFor = 0;
  private clock = 0;
  private blinkIn = 1.6;
  private blinkT = -1;
  private glanceIn = 1;
  private yaw = 0;
  private pitch = 0;
  private glanceYaw = 0;
  private glancePitch = 0;
  private seed = 1;
  private mood: Mood = 'calm';

  constructor(private readonly vrm: VRM, private readonly blush: { value: number } = { value: 0 }, private readonly laughter: Laughter = { mouth: 1, squint: 0 }) {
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
    this.clock += dt;
    mood = this.bashful(dt, mood, eye);
    this.mood = mood;
    this.blush.value = damp(this.blush.value, FLUSH[mood], 2.2, dt);
    this.express(dt, mood);
    this.look(dt, mood, eye);
  }

  /** A calm face stared at from close by turns shy. */
  private bashful(dt: number, mood: Mood, eye: THREE.Vector3 | null): Mood {
    const lookAt = this.vrm.lookAt;
    let near = false;
    if (mood === 'calm' && eye && lookAt) {
      lookAt.getLookAtWorldPosition(_head);
      lookAt.getLookAtWorldDirection(_front);
      _to.copy(eye).sub(_head);
      const d = _to.length();
      near = d < SHY_RANGE && _to.dot(_front) > d * CONTACT_COS;
    }
    if (this.shyFor > 0) {
      this.shyFor -= dt;
      if (mood !== 'calm') this.shyFor = 0;
      else if (this.shyFor > 0) return 'shy';
      this.stared = -SHY_REST;
      return mood;
    }
    this.stared = near || this.stared < 0 ? this.stared + dt : 0;
    if (near && this.stared > SHY_AFTER) this.shyFor = SHY_FOR;
    return mood;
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
      // A laugh comes in breaths.
      if (channel !== 'blink') manager.setValue(channel, this.level[channel] * (channel === 'aa' || channel === 'oh' || channel === 'Surprised' ? this.laughter.mouth : 1) * (channel === 'aa' && mood === 'laugh' ? 0.62 + 0.38 * Math.sin(this.clock * 15) : 1));
    }
    const squint = mood === 'laugh' ? this.laughter.squint * this.level.happy : 0;
    // A smile closes the lids most of the way by itself: together never past shut, or the lashes sink into the cheek.
    manager.setValue('blink', Math.min(Math.max(clamp(Math.max(this.level.blink, lid), 0, 1) * narrowed, squint), 1 - this.level.happy));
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
    if (mood === 'shy') {
      // Down and aside, with a peek now and then.
      const peek = Math.sin(this.clock * 1.9) > 0.78;
      yaw = peek ? 0 : 21;
      pitch = peek ? 0 : 12;
    }
    if (eye && (mood !== 'shy' || yaw === 0)) {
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
