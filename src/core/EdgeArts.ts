import type { EffectChip } from '../ui/EffectRow';
import * as THREE from 'three';
import type { BladeSkillId } from '../combat/blades';
import { fromFront } from '../combat/blades';
import { FAMILIES, Noon, eclipseDamage } from '../combat/families';
import type { Shot } from '../combat/elements/clash';
import { enemiesInCone } from '../combat/HitResolver';
import type { Enemy, HitWeight } from '../game/Enemies';
import {
  eclipseCut, eclipseDraw, eclipseFly, eclipseMouth, eclipseSwallow, emberBurn, noonGlow, noonOut, noonRise, noonStrike, sunfallLand, sunfallMark, sunfallTrail, winterBreath, winterCut,
} from '../visuals/vfx/arts/familyArts';
import { meteorFall, meteorHang, meteorLand, meteorLeap } from '../visuals/vfx/arts/fireAxeArts';
import type { Running } from './BladeArts';
import { PLAYER_BOUNDS, distanceXZ } from './GameSupport';
import { TwinArts } from './TwinArts';

/**
 * The greataxe's Sunfall and High Noon, Eclipse Edge, which the katana shares,
 * and the katana's Winter's Edge (#83, #101). Numbers and rules: `combat/families`.
 */

/** Eclipse Edge past the blade. */
interface Dark {
  x: number;
  z: number;
  yaw: number;
  head: number;
  power: number;
  shot: Shot | null;
  beat: number;
  struck: Set<number>;
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _tip = new THREE.Vector3();

export class EdgeArts extends TwinArts {
  protected readonly noon = new Noon();
  private noonBeat = 0;
  private noonLight = 0;
  private readonly darks: Dark[] = [];
  private swallowed = 0;
  private quick = false;

  protected override skillRange(spell: BladeSkillId): number {
    return spell === 'sunfall' ? FAMILIES.sunfall.range : super.skillRange(spell);
  }

  protected override beginSkill(id: BladeSkillId, aim: THREE.Vector3): void {
    super.beginSkill(id, aim);
    if (id === 'sunfall') this.aimSunfall(aim);
    else if (id === 'eclipsecut') {
      this.swallowed = 0;
      this.quick = this.mage.hand === 'katana';
      if (this.quick) this.mage.perform('eclipsecut_k');
    }
  }

  protected override updateSkill(b: Running, dt: number): void {
    switch (b.id) {
      case 'sunfall': this.updateSunfall(b, dt); break;
      case 'eclipsecut': this.updateEclipseEdge(b); break;
      case 'noon': this.updateRaise(b); break;
      case 'winteredge': this.updateWinter(b); break;
      default: super.updateSkill(b, dt);
    }
  }

  // ---- Sunfall ---------------------------------------------------------------------

  private aimSunfall(aim: THREE.Vector3): void {
    const s = FAMILIES.sunfall;
    const p = this.playerPos;
    let at: Enemy | null = null;
    let best: number = s.pick;
    if (!at) {
      for (const enemy of this.enemies.all) {
        const d = distanceXZ(enemy.pos, aim) - enemy.radius;
        if (!enemy.alive || d >= best) continue;
        best = d;
        at = enemy;
      }
    }
    const to = at ? at.pos : aim;
    const away = distanceXZ(to, p);
    const yaw = away > 0.1 ? Math.atan2(to.x - p.x, to.z - p.z) : this.playerFacing;
    // The feet stop short; what comes down where it was aimed is the axe.
    const go = Math.max(0, away - s.short);
    this.spot.set(THREE.MathUtils.clamp(p.x + Math.sin(yaw) * go, PLAYER_BOUNDS.xMin, PLAYER_BOUNDS.x), 0, THREE.MathUtils.clamp(p.z + Math.cos(yaw) * go, PLAYER_BOUNDS.zMin, PLAYER_BOUNDS.zMax));
    if (this.blade) this.blade.yaw = yaw;
    sunfallMark(this.vfx.matter, this.spot.x + Math.sin(yaw) * s.short, this.spot.z + Math.cos(yaw) * s.short, s.radius, s.crouch + s.air + 0.1);
  }

  private updateSunfall(b: Running, dt: number): void {
    const s = FAMILIES.sunfall;
    const p = this.playerPos;
    if (b.phase === 'tell') {
      if (b.t < s.crouch) return;
      // All the way over while it rises and hangs: it comes down on one spot.
      this.rush(distanceXZ(p, this.spot), s.air * s.fall, b.yaw);
      this.airborne = true;
      this.airY = p.y;
      this.jumpFromY = -Infinity;
      this.leap = { t: 0, dur: s.air, height: s.height, from: p.y, to: this.world.groundAt(this.spot.x, this.spot.z, p.y + 0.6), top: s.top, fall: s.fall };
      meteorLeap(this.vfx.matter, this.vfx.kit, p.x, p.y, p.z);
      this.audio.cue('sunfall_leap', { at: p });
      this.shake(0.3, 0.3);
      this.phase('move');
      return;
    }
    if (b.phase !== 'move') return;
    const u = Math.min(1, b.t / s.air);
    // Out of everyone's reach up there.
    if (this.pilgrim && u > 0.12) this.pilgrim.invuln = Math.max(this.pilgrim.invuln, 0.06);
    this.emit -= dt;
    if (this.emit <= 0) {
      this.emit = 0.016;
      this.point(_tip);
      if (u >= s.fall) meteorFall(this.vfx.matter, p.x, p.y, p.z, _tip, this.jumpVelocity);
      else if (u > s.top) meteorHang(this.vfx.matter, _tip, (u - s.top) / (s.fall - s.top));
      else sunfallTrail(this.vfx.matter, _tip, u);
    }
    if (this.airborne) return;
    this.dash = null;
    if (this.lastBlade) this.lastBlade.travelled = distanceXZ(this.from, p);
    this.blow(s.damage);
    const at = new THREE.Vector3(p.x + Math.sin(b.yaw) * s.short, 0, p.z + Math.cos(b.yaw) * s.short);
    at.y = this.world.heightAt(at.x, at.z);
    const wet = this.elements.takeUp(at.x, at.z, at.x, at.z) === 'tide';
    for (const enemy of this.enemies.enemiesInRadius(at, s.radius)) {
      if (enemy.airHeight > 3) continue;
      const u = Math.min(1, Math.max(0, distanceXZ(enemy.pos, at) - enemy.radius) / s.radius);
      this.cutDown(enemy, s.damage * (1 - (1 - s.rim) * u), 'heavy', 'sunfall');
      _dir.set(enemy.pos.x - p.x, 0, enemy.pos.z - p.z);
      if (_dir.lengthSq() < 0.01) _dir.set(Math.sin(b.yaw), 0, Math.cos(b.yaw));
      if (enemy.alive) this.enemies.react(enemy, _dir.normalize(), 1.1, 6, 0.8);
    }
    sunfallLand(this.vfx.matter, this.vfx.kit, at.x, at.y, at.z, s.radius, wet);
    if (!wet) meteorLand(this.vfx.matter, at.x, at.y, at.z, s.radius, (x, z) => this.world.heightAt(x, z));
    this.elements.blast('sunfall', at, s.radius);
    this.world.damageDestruction(at, s.radius * 0.8, (this.pilgrim?.stats.spellPower ?? 0) * s.damage, { heavy: true, color: 0xffb35a, craterRadius: 3.4, craterDepth: 1.3, spare: this.footing() });
    this.audio.cue('sunfall_land', { at });
    this.shake(0.9, 0.9);
    this.combatKick(8);
    this.endBlade();
  }

  // ---- Eclipse Edge ------------------------------------------------------------------------

  /** Is the dark open now? */
  private eclipsing(): boolean {
    const b = this.blade;
    if (b?.id !== 'eclipsecut') return false;
    const e = FAMILIES.eclipsecut;
    return b.phase === 'end' ? b.t <= e.after : b.t >= (this.quick ? e.quick : e.tell) - e.before;
  }

  private swallow(n: number): void {
    const e = FAMILIES.eclipsecut;
    const p = this.playerPos;
    this.swallowed += n;
    if (this.lastBlade) this.lastBlade.taken += n;
    if (this.pilgrim) {
      this.pilgrim.mana = Math.min(this.pilgrim.stats.maxMana, this.pilgrim.mana + e.focus * n);
      this.ui.updateVitals(this.pilgrim, true);
    }
    const yaw = this.blade?.yaw ?? this.playerFacing;
    eclipseSwallow(this.vfx.matter, p.x + Math.sin(yaw) * 2, p.y + 1.2, p.z + Math.cos(yaw) * 2, this.point(_tip));
    this.audio.cue('eclipsecut_swallow', { at: p });
    this.showPlayerStatus(this.swallowed > 1 ? `SWALLOWED ×${this.swallowed}` : 'SWALLOWED');
  }

  private updateEclipseEdge(b: Running): void {
    const e = FAMILIES.eclipsecut;
    const p = this.playerPos;
    const tell = this.quick ? e.quick : e.tell;
    if (this.eclipsing()) {
      eclipseMouth(this.vfx.matter, this.point(_tip), 0.2);
      _a.set(p.x + Math.sin(b.yaw) * 1.5, p.y + 1.2, p.z + Math.cos(b.yaw) * 1.5);
      const met = this.elements.intercept('eclipsecut', _a, e.mouth);
      if (met > 0) this.swallow(met);
    }
    if (b.phase === 'end') {
      if (b.t > e.after) this.endBlade();
      return;
    }
    if (b.t > 0.06 + this.beat * 0.07 && this.beat < 5) {
      this.beat++;
      eclipseDraw(this.vfx.matter, this.point(_tip), p.x, p.y, p.z);
    }
    if (b.t < tell) return;
    const power = eclipseDamage(this.swallowed, this.quick);
    this.blow(power);
    const ux = Math.sin(b.yaw);
    const uz = Math.cos(b.yaw);
    const dark: Dark = { x: p.x, z: p.z, yaw: b.yaw, head: 1, power: power * e.beyond, shot: null, beat: 0, struck: new Set() };
    eclipseCut(this.vfx.matter, this.vfx.kit, p.x, p.y, p.z, b.yaw, e.range, Math.min(e.most, this.swallowed));
    this.audio.cue('eclipsecut_cut', { at: p });
    _dir.set(ux, 0, uz);
    for (const enemy of enemiesInCone(this.enemies.all, p, b.yaw, e.range, e.halfAngle)) {
      if (this.elements.walled(p, enemy.pos)) continue;
      dark.struck.add(enemy.id);
      this.cutDown(enemy, power, 'heavy', 'eclipsecut');
      if (enemy.alive) this.enemies.react(enemy, _dir, 0.7, 0, 0.5);
    }
    _a.set(p.x + ux, p.y + 1.05, p.z + uz);
    _b.set(p.x + ux * e.length, this.world.heightAt(p.x + ux * e.length, p.z + uz * e.length) + 1.05, p.z + uz * e.length);
    dark.shot = this.elements.launch('eclipsecut', _a, _b, (e.length - 1) / e.speed, e.halfWidth, 0, 'wave');
    this.darks.push(dark);
    // The sweep is level and as wide as the arms: timber falls across it; only the axe goes through stone.
    const from = { x: p.x, z: p.z };
    this.world.slicePath([{ x: p.x + ux * 0.8, z: p.z + uz * 0.8 }, { x: p.x + ux * e.length, z: p.z + uz * e.length }], 0.9, from, null, { roll: 0.06, top: e.top, rock: !this.quick });
    this.clip(_a.set(p.x + ux * 2.6, p.y + 1, p.z + uz * 2.6), 1.6, 0.3);
    this.shake(this.quick ? 0.24 : 0.36, 0.36);
    this.combatKick(this.quick ? 3 : 4.2);
    this.fireHint('eclipsecut', 'Eclipse Edge. Shots that meet it are gone, and make the cut heavier.', 4600);
    this.phase('end');
  }

  /** One step of the dark past the blade; true when it is over. */
  private flyDark(d: Dark, dt: number): boolean {
    const e = FAMILIES.eclipsecut;
    const ux = Math.sin(d.yaw);
    const uz = Math.cos(d.yaw);
    const from = d.head;
    d.head = Math.min(e.length, d.head + e.speed * dt);
    const share = this.elements.at(d.shot, d.head - 1);
    if (share <= 0) return true;
    _a.set(d.x + ux * from, this.world.heightAt(d.x + ux * from, d.z + uz * from), d.z + uz * from);
    _b.set(d.x + ux * d.head, this.world.heightAt(d.x + ux * d.head, d.z + uz * d.head), d.z + uz * d.head);
    this.elements.markLine('eclipsecut', _a, _b, e.halfWidth);
    eclipseFly(this.vfx.matter, _b.x, _b.y, _b.z, d.yaw, e.halfWidth, e.speed, d.head / e.length, d.beat++);
    for (const enemy of this.enemies.enemiesAlongLine(_a, _b, e.halfWidth * 0.8)) {
      if (d.struck.has(enemy.id) || enemy.airHeight > e.top) continue;
      d.struck.add(enemy.id);
      if (!this.pilgrim) continue;
      const rolled = this.rollDamage(this.pilgrim.stats.spellPower * d.power * share);
      this.applyHit(enemy, rolled.damage, rolled.crit, 'eclipsecut', 'medium');
      if (this.lastBlade?.id === 'eclipsecut') this.lastBlade.hits++;
    }
    return d.head >= e.length;
  }

  protected override onPlayerHit(amount: number, heavy: boolean, source: THREE.Vector3, attacker?: Enemy): void {
    // A shot the reach of the dark missed by a hand still goes in; a blade does not.
    if (!attacker && !heavy && this.eclipsing() && this.blade && fromFront(this.playerPos.x, this.playerPos.z, this.blade.yaw, source.x, source.z)) {
      this.swallow(1);
      return;
    }
    this.noon.struck();
    super.onPlayerHit(amount, heavy, source, attacker);
  }

  // ---- High Noon -----------------------------------------------------------------------------

  private updateRaise(b: Running): void {
    if (b.t < FAMILIES.noon.raise) return;
    const p = this.playerPos;
    this.noon.begin();
    this.noonBeat = 0;
    noonStrike(this.vfx.matter, this.vfx.kit, this.point(_tip), p.x, p.y, p.z);
    this.audio.cue('noon_high', { at: p });
    this.showPlayerStatus('HIGH NOON');
    this.shake(0.24, 0.35);
    this.combatKick(2.4);
    this.fireHint('noon', 'High Noon. It climbs with every blow, yours and theirs, then burns out. Finish it before it does.', 5200);
    this.endBlade();
  }

  private updateNoon(dt: number): void {
    const n = this.noon;
    if (!n.high && n.out <= 0) return;
    if (!this.pilgrim?.carries('greataxe')) {
      n.end();
      return;
    }
    const p = this.playerPos;
    const on = this.elements.hero.soaked.t > 0 ? 'tide' : this.elements.takeUp(p.x, p.z, p.x, p.z);
    const before = n.power;
    const burnt = n.step(dt, on === 'solar' ? 'fire' : on === 'tide' ? 'water' : null);
    if (burnt) {
      noonOut(this.vfx.matter, this.point(_tip), p.x, p.y, p.z);
      this.audio.cue('noon_out', { at: p });
      this.showPlayerStatus('BURNT OUT');
      return;
    }
    if (n.high && before < FAMILIES.noon.burns && n.power >= FAMILIES.noon.burns) this.showPlayerStatus('THE AXE BURNS');
    this.noonBeat -= dt;
    this.noonLight -= dt;
    if (this.noonBeat > 0) return;
    if (!n.high) {
      this.noonBeat = 0.22;
      this.vfx.matter.smokeTrail(p.x, p.y + 0.5, p.z, 0, 0, 0.5);
      return;
    }
    this.noonBeat = 0.07 - n.power * 0.045;
    this.eachBlade((grip, tip) => {
      noonRise(this.vfx.matter, tip, p.x, p.y, p.z, n.power);
      // Only the head burns, not the haft.
      if (n.burning) for (let i = 0; i < 2; i++) emberBurn(this.vfx.matter, _a.lerpVectors(grip, tip, 0.72), tip, 0, 0, 0);
      if (this.noonLight <= 0) {
        this.noonLight = 0.25;
        noonGlow(this.vfx.matter, tip, n.power);
      }
    });
  }

  protected override burning(): boolean {
    return super.burning() || this.noon.burning;
  }

  protected override steadyFooting(): boolean {
    return this.noon.high || super.steadyFooting();
  }

  protected override speedScale(): number {
    return super.speedScale() * (this.noon.out > 0 ? FAMILIES.noon.slow : 1);
  }

  protected override applyHit(enemy: Enemy, amount: number, crit: boolean, source: string, weight: HitWeight): boolean {
    const own = !source.startsWith('reaction:');
    if (own) amount *= this.noon.damage;
    const killed = super.applyHit(enemy, amount, crit, source, weight);
    if (own) this.noon.landed();
    return killed;
  }

  // ---- Winter's Edge ----------------------------------------------------------------------------

  private updateWinter(b: Running): void {
    const w = FAMILIES.winteredge;
    const p = this.playerPos;
    if (b.t < w.tell) {
      if (b.t > this.beat * 0.04) winterBreath(this.vfx.matter, this.hilt(_a), p.x, p.y, p.z, Math.min(1, this.beat++ / 7));
      return;
    }
    this.blow(w.damage);
    const ux = Math.sin(b.yaw);
    const uz = Math.cos(b.yaw);
    _dir.set(ux, 0, uz);
    let froze = 0;
    // The blow first, then the cold on the ground: who stands in water is soaked, and that is what freezes.
    for (const enemy of enemiesInCone(this.enemies.all, p, b.yaw, w.range, w.halfAngle)) {
      if (this.elements.walled(p, enemy.pos)) continue;
      this.cutDown(enemy, w.damage, 'heavy', 'winteredge');
      if (!enemy.alive) continue;
      if (enemy.frozen) froze++;
      else this.enemies.react(enemy, _dir, 0.4, 0, 0.4);
    }
    winterCut(this.vfx.matter, this.vfx.kit, p.x, p.y, p.z, b.yaw, w.range, w.halfAngle, (x, z) => this.world.heightAt(x, z));
    this.audio.cue('winteredge_cut', { at: p });
    const at = _a.set(p.x + ux * w.at, 0, p.z + uz * w.at);
    at.y = this.world.heightAt(at.x, at.z);
    this.elements.blast('winteredge', at, w.radius);
    this.world.slicePath([{ x: p.x + ux * 0.8, z: p.z + uz * 0.8 }, { x: p.x + ux * w.range, z: p.z + uz * w.range }], 1, { x: p.x, z: p.z }, null, { roll: -0.1, top: w.top, rock: false });
    this.shake(froze > 0 ? 0.3 : 0.2, 0.28);
    this.combatKick(froze > 0 ? 3.6 : 2.6);
    this.fireHint('winteredge', 'Winter’s Edge. Wet them first: what is soaked freezes solid, and a frozen one shatters under the next heavy blow.', 4800);
    this.endBlade();
  }

  // ---- time -------------------------------------------------------------------------------------

  protected override updateBladeArts(dt: number): void {
    super.updateBladeArts(dt);
    if (!this.pilgrim || this.mode !== 'playing') return;
    for (let i = this.darks.length - 1; i >= 0; i--) {
      if (!this.flyDark(this.darks[i], dt)) continue;
      this.elements.end(this.darks[i].shot);
      this.darks.splice(i, 1);
    }
    this.updateNoon(dt);
  }

  protected override effects(out: EffectChip[]): void {
    super.effects(out);
    const { noon } = this;
    // How high it stands, in hundredths; burnt out it says so.
    if (noon.high) out.push({ id: 'noon', ring: noon.left / FAMILIES.noon.seconds, text: `${Math.round(noon.power * 100)}%`, hot: noon.burning });
    else if (noon.out > 0) out.push({ id: 'noon', ring: noon.out / FAMILIES.noon.out, text: `${Math.ceil(noon.out)}`, low: true });
  }

  protected override resetBladeArts(): void {
    super.resetBladeArts();
    this.noon.end();
    this.darks.length = 0;
    this.swallowed = 0;
  }

  override debugFamilies(): ReturnType<TwinArts['debugFamilies']> & { edge: () => { noon: { left: number; out: number; power: number; damage: number }; swallowed: number; darks: number } } {
    return {
      ...super.debugFamilies(),
      edge: () => ({ noon: { left: this.noon.left, out: this.noon.out, power: this.noon.power, damage: this.noon.damage }, swallowed: this.swallowed, darks: this.darks.length }),
    };
  }
}
