import * as THREE from 'three';
import { cleanName, isTameKind, MOST, MOST_BESIDE, nameFor, TAMING, type Companion, type Order, type TameKind } from '../game/companions';
import { CONSUMABLES, countOf, stackRoom, type FoodId } from '../game/inventory';
import type { Pilgrim } from '../game/Pilgrim';
import type { Beast } from '../world/creatures/brain';
import type { Creatures, CreatureKind } from '../world/creatures/Creatures';

/** What the keeper needs of the game. */
export interface KeeperHost {
  pilgrim(): Pilgrim | null;
  wildlife(): Creatures | null;
  /** Kneel (or reach out) toward the animal, food in hand. */
  give(friend: { kind: CreatureKind; x: number; y: number; z: number; brain: Beast }): void;
  say(eyebrow: string, title: string, sub: string): void;
  /** It shows on the hero's face. */
  glad(): void;
  key(): string;
  changed(): void;
  scene: THREE.Object3D;
}

const FOODS: readonly FoodId[] = ['fish', 'meat', 'apple'];
/** A stall fills the bag up to this many of each. */
const PER_STALL = 3;
const HOW: Record<TameKind, string> = { cat: 'the cat', dog: 'the dog', fox: 'the fox', horse: 'the horse', wolf: 'the wolf' };

/** What lies before the animal while it eats. */
function morsels(): Record<FoodId, THREE.Mesh> {
  const made = (parts: Array<[THREE.BufferGeometry, number, THREE.Matrix4]>): THREE.Mesh => {
    const pos: number[] = [];
    const nor: number[] = [];
    const col: number[] = [];
    for (const [g, hex, m] of parts) {
      const flat = (g.index ? g.toNonIndexed() : g).applyMatrix4(m);
      const c = new THREE.Color(hex);
      pos.push(...flat.getAttribute('position').array);
      nor.push(...flat.getAttribute('normal').array);
      for (let i = 0; i < flat.getAttribute('position').count; i++) col.push(c.r, c.g, c.b);
    }
    const all = new THREE.BufferGeometry();
    all.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    all.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    all.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const mesh = new THREE.Mesh(all, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }));
    mesh.visible = false;
    mesh.castShadow = true;
    return mesh;
  };
  const at = (x: number, y: number, z: number, sx: number, sy: number, sz: number, turn = 0): THREE.Matrix4 => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, turn)), new THREE.Vector3(sx, sy, sz));
  const ball = (): THREE.BufferGeometry => new THREE.SphereGeometry(1, 14, 10);
  const cone = (): THREE.BufferGeometry => new THREE.ConeGeometry(1, 1, 8);
  return {
    fish: made([[ball(), 0x7fa9c4, at(0, 0.035, 0, 0.12, 0.035, 0.05)], [ball(), 0xeaf2f4, at(0.01, 0.026, 0, 0.1, 0.028, 0.046)], [cone(), 0x5f8aa8, at(-0.14, 0.035, 0, 0.05, 0.08, 0.012, -1.571)], [ball(), 0x14202a, at(0.085, 0.045, 0.03, 0.009, 0.009, 0.009)]]),
    meat: made([[ball(), 0xb4583a, at(0.02, 0.05, 0, 0.095, 0.052, 0.062)], [ball(), 0xe09a72, at(0.085, 0.05, 0, 0.034, 0.042, 0.05)], [new THREE.CylinderGeometry(0.012, 0.012, 0.12, 8), 0xf6ead6, at(-0.11, 0.045, 0, 1, 1, 1, 1.571)], [ball(), 0xf6ead6, at(-0.17, 0.045, 0.012, 0.02, 0.02, 0.02)], [ball(), 0xf6ead6, at(-0.17, 0.045, -0.012, 0.02, 0.02, 0.02)]]),
    apple: made([[ball(), 0xd8302c, at(0, 0.05, 0, 0.056, 0.05, 0.056)], [ball(), 0xf07a4a, at(0.02, 0.062, 0.02, 0.036, 0.034, 0.036)], [new THREE.CylinderGeometry(0.004, 0.005, 0.04, 6), 0x5a3a26, at(0, 0.11, 0, 1, 1, 1, 0.25)], [ball(), 0x6fae3a, at(0.024, 0.112, 0, 0.024, 0.005, 0.012, 0.4)]]),
  };
}

/**
 * Companions (#148): one key feeds an animal that is at ease and, once it is
 * yours, tells it to follow or to wait at home. `companions.ts` has the rules,
 * the animals themselves live in `Creatures`; this keeps the two together.
 */
export class CompanionKeeper {
  /** Meals eaten so far by the ones not yet won. */
  private readonly fed = new WeakMap<Beast, number>();
  /** Who stands for each entry of the pilgrim's list. */
  private readonly beasts = new Map<Companion, Beast>();
  private readonly food = morsels();
  private eaten = 0;
  private last: Companion | null = null;

  constructor(private readonly host: KeeperHost) {
    for (const mesh of Object.values(this.food)) host.scene.add(mesh);
  }

  private get list(): Companion[] {
    return this.host.pilgrim()?.companions ?? [];
  }

  private beside(): number {
    return this.list.filter((c) => c.order === 'follow').length;
  }

  /** A journey begins: everyone is wild but those of this save. */
  restore(): void {
    this.beasts.clear();
    this.last = null;
    const wild = this.host.wildlife();
    if (!wild) return;
    wild.untame();
    let beside = 0;
    this.list.forEach((c, i) => {
      const beast = wild.tame(c.group, c.index, c.order, c.order === 'follow' ? beside++ : i, true);
      if (beast) this.beasts.set(c, beast);
    });
  }

  of(beast: Beast): Companion | null {
    for (const [c, b] of this.beasts) if (b === beast) return c;
    return null;
  }

  update(dt: number): void {
    if (this.eaten <= 0) return;
    this.eaten -= dt;
    for (const mesh of Object.values(this.food)) {
      if (!mesh.visible) continue;
      // Bite by bite.
      mesh.scale.setScalar(Math.max(0.001, Math.ceil(Math.min(1, this.eaten / 2.6) * 4) / 4) * (mesh.userData.size as number));
      if (this.eaten <= 0) mesh.visible = false;
    }
  }

  /** What the key would do here, for the prompt. */
  offer(friend: { kind: CreatureKind; brain: Beast } | null): string | null {
    if (!friend || !isTameKind(friend.kind)) return null;
    const mine = this.of(friend.brain);
    if (mine) return mine.order === 'follow' ? `Send ${mine.name} home` : `Take ${mine.name} along`;
    const { food } = TAMING[friend.kind];
    const have = countOf(this.host.pilgrim()?.bag ?? [], food);
    return have > 0 ? `Give ${CONSUMABLES[food].name} (${have})` : `Wants ${CONSUMABLES[food].name}`;
  }

  press(friend: { kind: CreatureKind; x: number; y: number; z: number; brain: Beast } | null): void {
    const pilgrim = this.host.pilgrim();
    if (!pilgrim) return;
    if (!friend || !isTameKind(friend.kind)) {
      // Nobody near: call or send the last one spoken to.
      const one = this.last ?? this.list.find((c) => c.order === 'follow') ?? this.list[0];
      if (one) this.order(one, one.order === 'follow' ? 'home' : 'follow');
      return;
    }
    const mine = this.of(friend.brain);
    if (mine) {
      this.order(mine, mine.order === 'follow' ? 'home' : 'follow');
      return;
    }
    const rule = TAMING[friend.kind];
    const meal = CONSUMABLES[rule.food];
    if (this.list.length >= MOST) {
      this.host.say('A FULL HEARTH', `${MOST} companions wait for you`, 'Set one free in the backpack to win another.');
      return;
    }
    if (!pilgrim.giveFood(rule.food)) {
      this.host.say('IT SNIFFS YOUR HAND', `${cap(HOW[friend.kind])} wants ${meal.name}`, 'The market stalls in Emberwick have food for animals.');
      return;
    }
    const morsel = this.food[rule.food];
    for (const mesh of Object.values(this.food)) mesh.visible = false;
    const { body } = friend.brain;
    this.host.give(friend);
    const reach = friend.kind === 'horse' ? 1.42 : friend.kind === 'wolf' ? 0.85 : friend.kind === 'cat' ? 0.38 : 0.52;
    // A horse eats from the hand.
    morsel.position.set(body.x + Math.sin(body.yaw) * reach, body.y + (friend.kind === 'horse' ? 1.24 : 0.02), body.z + Math.cos(body.yaw) * reach);
    morsel.rotation.y = body.yaw + 0.6;
    morsel.userData.size = friend.kind === 'wolf' ? 1.5 : 1.1;
    morsel.scale.setScalar(morsel.userData.size as number);
    morsel.visible = true;
    this.eaten = 2.9;
    const meals = (this.fed.get(friend.brain) ?? 0) + 1;
    if (meals < rule.meals) {
      this.fed.set(friend.brain, meals);
      this.host.say('IT EATS FROM YOUR HAND', `${cap(HOW[friend.kind])} trusts you a little`, `${rule.meals - meals} more ${rule.meals - meals === 1 ? 'meal' : 'meals'} and it may come with you.`);
      this.host.changed();
      return;
    }
    this.win(friend.brain, friend.kind);
  }

  private win(brain: Beast, kind: TameKind): Companion | null {
    const wild = this.host.wildlife();
    const id = wild?.idOf(brain);
    const pilgrim = this.host.pilgrim();
    if (!wild || !id || !pilgrim) return null;
    const order: Order = this.beside() < MOST_BESIDE ? 'follow' : 'home';
    const one: Companion = { group: id.group, index: id.index, kind, name: nameFor(kind, this.list), order };
    const beast = wild.tame(id.group, id.index, order, this.beside());
    if (!beast) return null;
    pilgrim.companions.push(one);
    this.beasts.set(one, beast);
    this.last = one;
    this.host.glad();
    this.host.say('A NEW COMPANION', one.name, order === 'follow' ? `${one.name} follows you. ${this.host.key()} sends ${one.name} home; names are in the backpack.` : `${MOST_BESIDE} walk with you already: ${one.name} waits in Emberwick.`);
    this.host.changed();
    return one;
  }

  order(one: Companion, order: Order): void {
    const beast = this.beasts.get(one);
    if (!beast) return;
    this.last = one;
    if (order === 'follow' && one.order !== 'follow' && this.beside() >= MOST_BESIDE) {
      this.host.say('ENOUGH AT YOUR SIDE', `${MOST_BESIDE} companions walk with you`, `Send one home, then call ${one.name}.`);
      return;
    }
    one.order = order;
    this.places();
    this.host.wildlife()?.order(beast, order, beast.master?.place ?? 0);
    this.host.say(order === 'follow' ? 'COMES WITH YOU' : 'GOES HOME', one.name, order === 'follow' ? 'It stays close, and finds you again if you lose it.' : 'It waits for you in Emberwick.');
    this.host.changed();
  }

  /** Nobody walks in another's place. */
  private places(): void {
    let i = 0;
    for (const c of this.list) {
      const master = this.beasts.get(c)?.master;
      if (master) master.place = c.order === 'follow' ? i++ : 0;
    }
  }

  rename(one: Companion, name: string): void {
    one.name = cleanName(name, one.name);
    this.host.changed();
  }

  /** Free again: it stays in the world where it came from. */
  release(one: Companion): void {
    const pilgrim = this.host.pilgrim();
    if (!pilgrim) return;
    pilgrim.companions = pilgrim.companions.filter((c) => c !== one);
    this.restore();
    this.host.say('FREE AGAIN', one.name, 'It goes back to where you met.');
    this.host.changed();
  }

  /** At a market stall: is there anything to take? */
  wants(): boolean {
    const bag = this.host.pilgrim()?.bag;
    return bag !== undefined && FOODS.some((id) => countOf(bag, id) < PER_STALL && stackRoom(bag, id) > 0);
  }

  stock(): void {
    const pilgrim = this.host.pilgrim();
    if (!pilgrim) return;
    const got: string[] = [];
    for (const id of FOODS) {
      const want = PER_STALL - countOf(pilgrim.bag, id);
      if (want > 0 && pilgrim.addConsumable(id, want) < want) got.push(CONSUMABLES[id].name);
    }
    this.host.say(got.length ? 'FOOD FOR ANIMALS' : 'BACKPACK FULL', got.join(', ') || 'No room for food', got.length ? `${this.host.key()} feeds an animal that is at ease with you.` : 'Discard something first.');
    this.host.changed();
  }

  /** Debug and checks. */
  state(): Array<Companion & { x: number; y: number; z: number; state: string; clip: string }> {
    return this.list.flatMap((c) => {
      const b = this.beasts.get(c);
      return b ? [{ ...c, x: b.body.x, y: b.body.y, z: b.body.z, state: b.state, clip: b.body.clip }] : [];
    });
  }

  dispose(): void {
    for (const mesh of Object.values(this.food)) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
  }
}

const cap = (s: string): string => s[0].toUpperCase() + s.slice(1);
