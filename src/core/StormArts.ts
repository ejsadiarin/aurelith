import * as THREE from 'three';
import { AIR } from '../combat/air';
import type { BladeSkillId } from '../combat/blades';
import type { Shot } from '../combat/elements/clash';
import { FAMILIES } from '../combat/families';
import type { EdgeElement } from '../combat/elements/table';
import type { Enemy, HitWeight } from '../game/Enemies';
import { sunrendWall } from '../visuals/vfx/arts/fireAxeArts';
import { galeFire, galeFireBurst, galeFly, galeLift, galeLoose, lanceBolt, skyJump, skyRise, skyStrike, skyWarn } from '../visuals/vfx/arts/stormBladeArts';
import { thunderCoil } from '../visuals/vfx/arts/familyArts';
import type { Running } from './BladeArts';
import { FireArts } from './FireArts';
import { PLAYER_BOUNDS, distanceXZ } from './GameSupport';

/**
 * Wind and lightning on steel (#111): the katana's Gale Draw and Skyclap, the
 * spear's Stormlance. Gale Draw lifts, Thunderstep charges, Skyclap falls on
 * them and jumps to whoever is charged; Stormlance runs through ice (which
 * bursts into water) and through the water. Numbers: `combat/families`.
 */
interface WindBlade {
  x: number;
  z: number;
  yaw: number;
  head: number;
  shot: Shot | null;
  edge: EdgeElement | null;
  beat: number;
  struck: Set<number>;
  /** Metres of burning ground it has taken up; the fire rides on it. */
  fire: number;
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _tip = new THREE.Vector3();

export class StormArts extends FireArts {
  private readonly winds: WindBlade[] = [];
  private gone = false;

  protected override skillRange(spell: BladeSkillId): number {
    return spell === 'skyclap' ? FAMILIES.skyclap.range : super.skillRange(spell);
  }

  protected override beginSkill(id: BladeSkillId, aim: THREE.Vector3): void {
    super.beginSkill(id, aim);
    if (id === 'skyclap') this.aimSkyclap(aim);
  }

  protected override updateSkill(b: Running, dt: number): void {
    switch (b.id) {
      case 'galedraw': this.updateGaleDraw(b); break;
      case 'skyclap': this.updateSkyclap(b); break;
      case 'stormlance': this.updateStormlance(b); break;
      default: super.updateSkill(b, dt);
    }
  }

  private smite(enemy: Enemy, power: number, weight: HitWeight, source: BladeSkillId): void {
    if (!enemy.alive || !this.pilgrim) return;
    const rolled = this.rollDamage(this.pilgrim.stats.spellPower * power * this.ebbPower);
    this.applyHit(enemy, rolled.damage, rolled.crit, source, weight);
    if (this.lastBlade?.id === source) this.lastBlade.hits++;
  }

  // ---- Gale Draw --------------------------------------------------------------------------

  private updateGaleDraw(b: Running): void {
    const g = FAMILIES.galedraw;
    if (b.t < g.tell) return;
    const p = this.playerPos;
    const ux = Math.sin(b.yaw);
    const uz = Math.cos(b.yaw);
    this.blow(g.damage);
    galeLoose(this.vfx.matter, this.vfx.kit, p.x, p.y, p.z, b.yaw);
    _a.set(p.x + ux, p.y + 1.1, p.z + uz);
    _b.set(p.x + ux * g.length, this.world.heightAt(p.x + ux * g.length, p.z + uz * g.length) + 1.1, p.z + uz * g.length);
    this.elements.edge = this.edge;
    const shot = this.elements.launch('galedraw', _a, _b, (g.length - 1) / g.speed, g.halfWidth, 0, 'wave');
    this.elements.edge = null;
    this.winds.push({ x: p.x, z: p.z, yaw: b.yaw, head: 0.5, shot, edge: this.edge, beat: 0, struck: new Set(), fire: 0 });
    // Timber in its way is split upright; stone is not.
    this.world.slicePath([{ x: p.x + ux * 0.8, z: p.z + uz * 0.8 }, { x: p.x + ux * g.length, z: p.z + uz * g.length }], 0.9, { x: p.x, z: p.z }, null, { roll: 1.1, top: 3.4, rock: false });
    this.audio.cue('galedraw', { at: p, part: 'impact' });
    this.shake(0.18, 0.22);
    this.combatKick(2.8);
    this.fireHint('galedraw', 'Gale Draw. Whoever it lifts cannot answer. Follow them up.', 4400);
    this.endBlade();
  }

  private stepWind(w: WindBlade, dt: number): boolean {
    const g = FAMILIES.galedraw;
    const ux = Math.sin(w.yaw);
    const uz = Math.cos(w.yaw);
    const from = w.head;
    w.head = Math.min(g.length, w.head + g.speed * dt);
    const share = this.elements.at(w.shot, Math.max(0, w.head - 1));
    if (share <= 0) {
      this.letFireGo(w, from);
      return true;
    }
    _a.set(w.x + ux * from, 0, w.z + uz * from);
    _b.set(w.x + ux * w.head, 0, w.z + uz * w.head);
    // Fire on its way goes along with it, and the ground is left dark behind.
    const lifted = this.elements.liftFire(_a.x, _a.z, _b.x, _b.z, g.lifts);
    if (lifted > 0) {
      if (w.fire === 0) {
        this.elements.announce('gather', 'gale', _b.x, _b.z, 2, ux, uz);
        this.audio.cue('sunrend', { at: _b, part: 'impact', gain: 0.6, aside: true });
      }
      w.fire += lifted;
      w.edge = 'solar';
    }
    const soil = (x: number, z: number): number => this.world.heightAt(x, z);
    if (w.fire > 0) galeFire(this.vfx.matter, _b.x, soil, _b.z, w.yaw, g.speed, w.head / g.length, Math.min(1, w.fire / 40), g.lifts, w.beat);
    galeFly(this.vfx.matter, _b.x, this.world.heightAt(_b.x, _b.z), _b.z, w.yaw, g.speed, w.head / g.length, w.edge === 'solar', w.beat++);
    // Bare wind fans what burns; with the fire on its back it leaves none behind (Wildfire still runs before it).
    if (w.fire === 0) this.elements.markLine('galedraw', _a, _b, g.halfWidth * 0.8);
    else this.elements.onWind?.(_b.x, _b.z, ux, uz, g.halfWidth);
    this.elements.edge = w.edge;
    for (const enemy of this.enemies.enemiesAlongLine(_a, _b, g.halfWidth)) {
      if (w.struck.has(enemy.id) || enemy.airHeight > 4) continue;
      w.struck.add(enemy.id);
      this.smite(enemy, g.damage * share * (w.fire > 0 ? g.rides : 1), 'medium', 'galedraw');
      if (!enemy.alive) continue;
      galeLift(this.vfx.matter, this.vfx.kit, enemy.pos.x, enemy.pos.y, enemy.pos.z);
      this.enemies.react(enemy, _dir.set(ux, 0, uz), 0.12, g.launch, 0.8);
    }
    this.elements.edge = null;
    if (w.head < g.length) return false;
    this.letFireGo(w, w.head);
    return true;
  }

  /** Where the blade of wind ends, the fire it carried goes on: a fan of it, over everyone there. */
  private letFireGo(w: WindBlade, head: number): void {
    if (w.fire === 0 || !this.pilgrim) return;
    const g = FAMILIES.galedraw;
    const x = w.x + Math.sin(w.yaw) * head;
    const z = w.z + Math.cos(w.yaw) * head;
    const soil = (px: number, pz: number): number => this.world.heightAt(px, pz);
    galeFireBurst(this.vfx.matter, this.vfx.kit, x, soil(x, z), z, w.yaw);
    this.elements.announce('spread', 'gale', x, z, 3, Math.sin(w.yaw), Math.cos(w.yaw));
    this.audio.cue('sunrend', { at: _tip.set(x, soil(x, z) + 1, z), part: 'impact', aside: true });
    this.shake(0.3, 0.3);
    const struck = new Set<Enemy>();
    const rows = 4;
    for (let k = 0; k < rows; k++) {
      const d = (g.fan * (k + 1)) / rows;
      this.scheduler.schedule(k * 0.06, () => {
        if (!this.pilgrim || this.mode !== 'playing') return;
        for (let i = -2; i <= 2; i++) {
          const yaw = w.yaw + (i / 2) * g.half;
          const px = x + Math.sin(yaw) * d;
          const pz = z + Math.cos(yaw) * d;
          sunrendWall(this.vfx.matter, px, soil, pz, yaw, Math.max(0.5, d * 0.17), 16, k / rows, k + i + 2);
          this.elements.kindle(px, pz, 0.8 + d * 0.1, 0.25);
        }
        for (const enemy of this.enemies.enemiesInRadius(_tip.set(x, soil(x, z), z), d)) {
          const dx = enemy.pos.x - x;
          const dz = enemy.pos.z - z;
          const off = Math.abs(Math.atan2(dx * Math.cos(w.yaw) - dz * Math.sin(w.yaw), dx * Math.sin(w.yaw) + dz * Math.cos(w.yaw)));
          if (struck.has(enemy) || enemy.airHeight > 4 || (off > g.half + 0.25 && Math.hypot(dx, dz) > 1.6)) continue;
          struck.add(enemy);
          this.elements.edge = 'solar';
          this.smite(enemy, g.burst, 'medium', 'galedraw');
          this.elements.edge = null;
        }
      });
    }
  }

  // ---- Skyclap ---------------------------------------------------------------------------------

  private aimSkyclap(aim: THREE.Vector3): void {
    const s = FAMILIES.skyclap;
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
    // #214: a leap comes down where they are walking to, most of the way; who stops or turns is missed by that much.
    const to = at ? this.ahead(at, (s.tell + s.air) * (this.struckDown ? AIR.quick : 1) * 0.7, _tip) : aim;
    const away = distanceXZ(to, p);
    const yaw = away > 0.1 ? Math.atan2(to.x - p.x, to.z - p.z) : this.playerFacing;
    // The feet come down beside them, not inside.
    const go = Math.max(0, away - (at ? at.radius + 0.7 : 0));
    this.spot.set(THREE.MathUtils.clamp(p.x + Math.sin(yaw) * go, PLAYER_BOUNDS.xMin, PLAYER_BOUNDS.x), 0, THREE.MathUtils.clamp(p.z + Math.cos(yaw) * go, PLAYER_BOUNDS.zMin, PLAYER_BOUNDS.zMax));
    this.carried = at;
    if (this.blade) this.blade.yaw = yaw;
  }

  private setGone(on: boolean): void {
    if (this.gone === on) return;
    this.gone = on;
    this.mage.root.visible = !on;
  }

  private updateSkyclap(b: Running): void {
    const s = FAMILIES.skyclap;
    const p = this.playerPos;
    if (b.phase === 'tell') {
      if (b.t > this.beat * 0.035) thunderCoil(this.vfx.matter, this.vfx.kit, p.x, p.y, p.z, Math.min(1, this.beat++ / 5));
      const quick = this.struckDown ? AIR.quick : 1;
      if (b.t < s.tell * quick) return;
      const air = s.air * quick;
      this.rush(distanceXZ(p, this.spot), air * 0.8, b.yaw);
      this.airborne = true;
      this.airY = p.y;
      this.jumpFromY = -Infinity;
      const to = this.world.groundAt(this.spot.x, this.spot.z, p.y + 0.6);
      this.leap = this.struckDown ? { t: 0, dur: air, height: 0.5, from: p.y, to } : { t: 0, dur: air, height: s.height, from: p.y, to, top: 0.4, fall: 0.86 };
      if (!this.struckDown) skyRise(this.vfx.matter, this.vfx.kit, p.x, p.y, p.z);
      this.audio.cue('thunderstep_go', { at: p });
      this.shake(0.24, 0.24);
      this.beat = 0;
      this.phase('move');
      return;
    }
    if (b.phase !== 'move') return;
    if (this.pilgrim) this.pilgrim.invuln = Math.max(this.pilgrim.invuln, 0.12);
    if (b.t > s.gone && !this.struckDown) this.setGone(true);
    if (b.t > this.beat * 0.045) {
      this.beat++;
      skyWarn(this.vfx.kit, this.spot.x, this.world.heightAt(this.spot.x, this.spot.z), this.spot.z, s.radius, Math.min(1, b.t / (s.air * (this.struckDown ? AIR.quick : 1))));
    }
    if (this.airborne) return;
    this.dash = null;
    this.setGone(false);
    if (this.lastBlade) this.lastBlade.travelled = distanceXZ(this.from, p);
    if (this.carried?.alive) b.yaw = Math.atan2(this.carried.pos.x - p.x, this.carried.pos.z - p.z);
    this.blow(s.damage);
    const at = new THREE.Vector3(p.x, this.world.heightAt(p.x, p.z), p.z);
    at.y = Math.max(at.y, p.y);
    // Who carried a charge before this; the strike itself charges the rest.
    const charged = this.enemies.all.filter((e) => e.alive && e.elements.charged.t > 0 && distanceXZ(e.pos, at) <= s.jump + e.radius);
    this.iceToWater(at, at, s.radius);
    const wet = this.elements.isWet(at.x, at.z);
    skyStrike(this.vfx.matter, this.vfx.kit, at.x, at.y, at.z, s.radius, wet);
    for (const enemy of this.enemies.enemiesInRadius(at, s.radius)) {
      if (enemy.airHeight > 7) continue;
      const u = Math.min(1, Math.max(0, distanceXZ(enemy.pos, at) - enemy.radius) / s.radius);
      this.cutDown(enemy, s.damage * (1 - (1 - s.rim) * u), 'heavy', 'skyclap');
      _dir.set(enemy.pos.x - at.x, 0, enemy.pos.z - at.z);
      if (_dir.lengthSq() < 0.01) _dir.set(Math.sin(b.yaw), 0, Math.cos(b.yaw));
      if (enemy.alive) this.enemies.react(enemy, _dir.normalize(), 0.6, 0, 0.7);
    }
    this.elements.blast('skyclap', at, s.radius);
    this.elements.shock(at.x, at.z);
    this.world.damageDestruction(at, s.radius * 0.7, (this.pilgrim?.stats.spellPower ?? 0) * s.damage, { heavy: true, color: 0xbfe9ff, craterRadius: 1.7, craterDepth: 0.5, spare: this.footing() });
    this.audio.cue('skyclap', { at, part: 'impact' });
    this.shake(0.7, 0.6);
    this.combatKick(6);
    // It goes on, one after the other, to each of them.
    let from = new THREE.Vector3(at.x, at.y + 1.2, at.z);
    charged.sort((x, y) => distanceXZ(x.pos, at) - distanceXZ(y.pos, at));
    charged.forEach((enemy, i) => {
      const start = from;
      from = new THREE.Vector3(enemy.pos.x, enemy.pos.y + enemy.model.height * 0.55, enemy.pos.z);
      this.scheduler.schedule(0.08 + i * 0.06, () => {
        if (!enemy.alive || this.mode !== 'playing') return;
        skyJump(this.vfx.matter, this.vfx.kit, start.x, start.y, start.z, enemy.pos.x, enemy.pos.y + enemy.model.height * 0.55, enemy.pos.z);
        this.audio.cue('reaction:discharge', { at: enemy.pos, aside: true });
        this.smite(enemy, s.jumpDamage, 'medium', 'skyclap');
        if (enemy.alive) this.enemies.react(enemy, _dir.set(0, 0, 1), 0, 0, 0.5);
      });
    });
    if (this.lastBlade) this.lastBlade.taken = charged.length;
    if (charged.length > 1) this.showPlayerStatus(`THUNDER ×${charged.length}`);
    this.fireHint('skyclap', 'Skyclap. It jumps on to everyone who carries a charge: Thunderstep through them first.', 4600);
    this.endBlade();
  }

  // ---- Stormlance -------------------------------------------------------------------------------------

  private updateStormlance(b: Running): void {
    const s = FAMILIES.stormlance;
    const p = this.playerPos;
    if (b.t < s.tell) {
      if (b.t > this.beat * 0.05) {
        this.beat++;
        this.point(_tip);
        skyWarn(this.vfx.kit, _tip.x, _tip.y - 0.3, _tip.z, 0.5, 0.3);
      }
      return;
    }
    this.blow(s.damage);
    const ux = Math.sin(b.yaw);
    const uz = Math.cos(b.yaw);
    this.point(_tip);
    const end = new THREE.Vector3(p.x + ux * s.length, 0, p.z + uz * s.length);
    end.y = this.world.heightAt(end.x, end.z) + 1.1;
    // Ice goes first: there is no wall of it left to stop the bolt, only water to carry it.
    this.iceToWater(p, end, s.halfWidth + 0.5);
    const met = this.elements.beam('stormlance', _a.set(p.x + ux * 0.6, p.y + 1.1, p.z + uz * 0.6), end, s.halfWidth);
    const share = met.strength;
    lanceBolt(this.vfx.matter, this.vfx.kit, _tip, end, (x, z) => this.world.heightAt(x, z));
    this.audio.cue('stormlance', { at: p, part: 'impact' });
    if (share > 0) {
      for (const enemy of this.enemies.enemiesAlongLine(p, end, s.halfWidth)) {
        if (enemy.airHeight > 3) continue;
        this.cutDown(enemy, s.damage * share, 'heavy', 'stormlance');
        if (enemy.alive) this.enemies.react(enemy, _dir.set(ux, 0, uz), 0.5, 0, 0.55);
      }
    }
    // The first water on its way takes it through all of the pool.
    for (let d = 1.5; d <= s.length; d += 0.75) {
      const x = p.x + ux * d;
      const z = p.z + uz * d;
      if (!this.elements.isWet(x, z)) continue;
      this.elements.shock(x, z);
      this.showPlayerStatus('THE WATER CARRIES IT');
      break;
    }
    for (let d = 2; d < s.length; d += 3) this.clip(_a.set(p.x + ux * d, this.world.heightAt(p.x + ux * d, p.z + uz * d) + 1, p.z + uz * d), 1.1, 0.6);
    this.shake(0.34, 0.35);
    this.combatKick(3.8);
    this.fireHint('stormlance', 'Stormlance. Ice on its line bursts into water, and water takes it to everyone standing in it.', 4800);
    this.endBlade();
  }

  // ---- time -----------------------------------------------------------------------------------------------

  protected override updateBladeArts(dt: number): void {
    super.updateBladeArts(dt);
    if (this.gone && this.blade?.id !== 'skyclap') this.setGone(false);
    if (!this.pilgrim || this.mode !== 'playing') return;
    for (let i = this.winds.length - 1; i >= 0; i--) {
      if (!this.stepWind(this.winds[i], dt)) continue;
      this.elements.end(this.winds[i].shot);
      this.winds.splice(i, 1);
    }
  }

  protected override resetBladeArts(): void {
    super.resetBladeArts();
    this.setGone(false);
    this.winds.length = 0;
  }
}
