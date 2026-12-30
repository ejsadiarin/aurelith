import type { HeadRow, HeadSign } from '../ui/HeadRow';
import { Duel, type DuelSide, type DuelTurn } from '../game/duel';
import type { RivalLevel } from '../game/ai/rival';
import type { LoadoutArt } from '../game/loadout';
import type { HeroId } from '../game/types';
import { PAIRS, PLAYSTYLES, type Playstyle } from '../training/presets';
import type { DuelHud, DuelSummary } from '../ui/DuelHud';
import { STRINGS } from '../ui/strings';
import { DuelBody } from './DuelBody';
import type { RivalFighter } from './RivalFighter';
import { rand } from './rng';
import type { Intent } from '../game/ai/rival';

/** Where the two stand as a round begins: on the open floor, twelve metres apart. */
const CORNERS = { player: { x: 0, z: 13, facing: Math.PI }, rival: { x: 0, z: 1, facing: 0 } } as const;

export const RIVAL_STYLES: readonly Playstyle[] = [...PLAYSTYLES, ...PAIRS];

/**
 * #82: duels in the Training Grounds: the rival and its frames, the rounds, what
 * is shown of them and what is left when they are over. The rules of a round are
 * `Duel`; the rival's body is `RivalFighter`, built for the first duel and kept.
 */
export class DuelMode extends DuelBody {
  protected rival: RivalFighter | null = null;
  private duelHud: DuelHud | null = null;
  private rivalStyle: Playstyle | null = null;
  private rivalLevel: RivalLevel = 'middle';
  private asked = 0;
  private lastSummary: DuelSummary | null = null;
  private readonly left: Record<DuelSide, number> = { player: 1, rival: 1 };
  /** Harness: plays the player's side instead of the keys. */
  private pilot: ((view: unknown) => Partial<Intent> | null) | null = null;

  get duelling(): boolean {
    return this.duel !== null;
  }

  /** `styleId`: a playstyle or a ready-made pair of the panel. */
  async startDuel(styleId: string, level: RivalLevel): Promise<boolean> {
    const style = RIVAL_STYLES.find((s) => s.id === styleId);
    const { pilgrim } = this;
    if (!style || !pilgrim || !this.trainingRun || this.mode !== 'playing') return false;
    this.stopDuel();
    const turn = ++this.asked;
    this.training?.syncDuel(true);
    const [{ RivalFighter }, { DuelHud }] = await Promise.all([import('./RivalFighter'), import('../ui/DuelHud')]);
    this.duelHud ??= this.buildHud(new DuelHud({ again: () => void this.startDuel(this.rivalStyle!.id, this.rivalLevel), done: () => this.stopDuel() }));
    const rival = (this.rival ??= this.buildRival(RivalFighter));
    // Whoever the player is, the rival is the other one.
    const hero: HeroId = pilgrim.heroId === 'seraphine' ? 'elian' : 'seraphine';
    const ready = await rival.become(style, hero, pilgrim, level).catch((error: unknown) => {
      console.warn('AURELITH: the rival could not take the field', error);
      return false;
    });
    // Another one was asked for meanwhile, or the player left.
    if (turn !== this.asked || !this.trainingRun || this.mode !== 'playing' || this.pilgrim !== pilgrim) return false;
    if (!ready) {
      this.training?.syncDuel(false);
      return false;
    }
    this.rivalStyle = style;
    this.rivalLevel = level;
    this.lastSummary = null;
    this.enemies.clearDummies();
    if (this.flight.active) this.leaveFlight();
    const duel = new Duel();
    this.duel = duel;
    rival.enter(duel);
    this.foe = this.enemies.spawnFighter(rival.asFighter, rival.myElements.hero);
    this.elements.foe = rival.myElements;
    rival.myElements.foe = this.elements;
    this.duelHud.open(style.name, STRINGS.duel.levels[level]);
    this.training?.syncDuel(true);
    this.beginRound();
    if (rival.left.length > 0) this.ui.showTutorial(STRINGS.duel.without(style.name, rival.left), 5200);
    return true;
  }

  private buildHud(hud: DuelHud): DuelHud {
    this.disposers.push(() => hud.dispose());
    return hud;
  }

  private buildRival(Fighter: typeof RivalFighter): RivalFighter {
    const { scene, camera, renderer, world, vfx, audio, assets, settings, elements } = this;
    const rival = new Fighter({
      scene, camera, renderer, world, vfx, audio, assets, settings, elements,
      random: rand,
      player: this.asFighter,
      charging: () => this.chargeState.active,
      breathing: () => this.tidalTimer > 0,
      domed: () => this.barriers.some((b) => b.id === 'cloister'),
      text: (x, y, z, text) => {
        const at = this.projectWorld(x, y, z);
        if (at) this.ui.spawnCombatText(at.x, at.y, text, 'status');
      },
      link: () => this.compileScene(),
    });
    this.disposers.push(
      () => rival.dispose(),
      this.events.on('cast', (e) => {
        if (e.source === 'player' && this.duel?.phase === 'fight') this.duel.ledgers.player.cast(e.id);
      }),
      rival.events.on('cast', (e) => {
        if (e.source === 'player' && this.duel?.phase === 'fight') this.duel.ledgers.rival.cast(e.id);
      }),
    );
    return rival;
  }

  /** Both fresh, the ground whole, each in their corner. */
  private beginRound(): void {
    const { duel, rival } = this;
    if (!duel || !rival) return;
    // What was earned in one round is there in the next.
    const earned = this.resonance.value;
    this.freshFor(CORNERS.player.x, CORNERS.player.z, CORNERS.player.facing);
    if (duel.round > 1) this.resonance.add(earned);
    rival.beginRound(CORNERS.rival.x, CORNERS.rival.z, CORNERS.rival.facing);
    this.vfx.matter.clear();
    this.world.resetDestruction();
    this.cameraYaw = 0;
    // #219: nobody has to look for the other one first.
    if (this.cameraFollowsMark && this.foe) this.setLock(this.foe);
    this.combatTimer = 0;
    this.ui.updateVitals(this.pilgrim!, true);
    this.duelHud?.round(duel.wins);
    this.ui.showBanner(STRINGS.duel.round(duel.round), this.rivalStyle!.name, STRINGS.duel.score(duel.wins.player, duel.wins.rival), 1500);
    this.debugNeedsRender = true;
  }

  /** The duel ends here, however far it got; nothing of it stays in the world. */
  stopDuel(): void {
    this.asked++;
    this.duelHud?.close();
    this.training?.syncDuel(false);
    const { duel, rival } = this;
    if (!duel || !rival) return;
    this.letGo();
    // Bound and marked ones let go while there still is somebody.
    this.freshFor(this.playerPos.x, this.playerPos.z, this.playerFacing);
    rival.leave();
    if (this.foe) this.enemies.removeFighter(this.foe);
    this.setLock(null);
    this.clearTarget();
    this.foe = null;
    this.duel = null;
    this.elements.foe = rival.myElements.foe = null;
    this.elements.clear();
    this.vfx.matter.clear();
    this.world.resetDestruction();
    this.resonance.reset();
    this.debugNeedsRender = true;
  }

  /** Per frame while playing, after the player's own arts. */
  /** #227: one row of signs over each fighter's head. */
  private readonly rows: Partial<Record<DuelSide, HeadRow>> = {};
  private readonly signs: HeadSign[] = [];
  private signsDue = 0;

  protected override renderHUD(dt: number, inCombat: boolean): void {
    super.renderHUD(dt, inCombat);
    this.signsDue -= dt;
    const fresh = this.signsDue <= 0;
    if (fresh) this.signsDue = 0.06;
    this.rowOver('player', this, 2.08, fresh);
    this.rowOver('rival', this.duel ? this.rival : null, 2.3, fresh);
  }

  private rowOver(side: DuelSide, body: DuelBody | null, up: number, fresh: boolean): void {
    if (!body && !this.rows[side]) return;
    const row = (this.rows[side] ??= this.ui.headRow());
    if (!body) return row.place(null);
    if (fresh) {
      body.headSigns(this.signs);
      row.fill(this.signs);
    }
    const { x, y, z } = body.asFighter.pos;
    row.place(this.projectWorld(x, y + up, z));
  }

  protected updateDuel(dt: number): void {
    const { duel, rival, pilgrim } = this;
    if (!duel || !rival || !pilgrim) return;
    if (duel.phase === 'over') {
      rival.frame(dt);
      return;
    }
    rival.frame(dt);
    if (duel.phase === 'fight') {
      const down = !rival.asFighter.alive;
      if (pilgrim.dead || down) {
        duel.fell(pilgrim.dead && down ? null : down ? 'rival' : 'player');
        const last = duel.winner !== null;
        this.ui.showBanner(last ? STRINGS.duel.decided : STRINGS.duel.round(duel.round), down ? (pilgrim.dead ? STRINGS.duel.both : STRINGS.duel.won) : STRINGS.duel.lost, STRINGS.duel.score(duel.wins.player, duel.wins.rival), 2200);
        this.duelHud?.round(duel.wins);
      }
    }
    this.left.player = pilgrim.hp / pilgrim.stats.maxHp;
    this.left.rival = rival.asFighter.hp / rival.asFighter.maxHp;
    this.turned(duel.step(dt, this.left));
    this.duelHud?.update(this.left.rival, dt);
  }

  private turned(turn: DuelTurn): void {
    if (turn === 'fight') this.ui.showBanner('', STRINGS.duel.fight, '', 700);
    else if (turn === 'round') this.beginRound();
    else if (turn === 'over') {
      this.lastSummary = this.summary();
      this.ui.hideBanner();
      this.duelHud?.showSummary(this.lastSummary);
    }
  }

  private summary(): DuelSummary {
    const duel = this.duel!;
    const side = (who: DuelSide, name: string) => {
      const ledger = duel.ledgers[who];
      return { name, damage: ledger.damage, rows: ledger.rows(), perfect: ledger.perfect, defended: ledger.defended, taken: ledger.taken, caughtOpen: ledger.caughtOpen };
    };
    return { won: duel.winner === 'player', wins: { ...duel.wins }, seconds: duel.seconds, player: side('player', STRINGS.duel.you), rival: side('rival', this.rivalStyle!.name) };
  }

  // ---- what a duel leaves out ---------------------------------------------------------------

  protected override castUltimate(): void {
    // #257: Cleave can be seen coming and got out of the way of; the others wait for #81.
    if (!this.duel || (this.duel.phase === 'fight' && this.pilgrim?.ultimate === 'cleave')) {
      super.castUltimate();
      return;
    }
    this.audio.ui();
    this.ui.showTutorial(STRINGS.duel.noUltimate, 3200);
  }

  protected override toggleFlight(): void {
    if (!this.duel) super.toggleFlight();
    else this.ui.showTutorial(STRINGS.duel.noFlight, 3200);
  }

  protected override toggleRide(): void {
    if (!this.duel) super.toggleRide();
    else this.ui.showTutorial(STRINGS.duel.noRide, 3200);
  }

  /** Nobody reads how a skill works in the middle of a duel. */
  protected override fireHint(key: string, text: string, duration?: number): void {
    if (!this.duel) super.fireHint(key, text, duration);
  }

  /** `__aurelith.rival` (#82). */
  debugRival() {
    const phase = (): string => this.duel?.phase ?? 'none';
    return {
      start: (style = 'thunder', level: RivalLevel = 'middle') => this.startDuel(style, level),
      stop: () => this.stopDuel(),
      state: () => ({
        phase: phase(),
        round: this.duel?.round ?? 0,
        wins: this.duel ? { ...this.duel.wins } : null,
        seconds: this.duel?.seconds ?? 0,
        level: this.rivalLevel,
        rival: this.duel && this.rival ? this.rival.debugRival() : null,
        player: this.pilgrim ? { hp: this.pilgrim.hp, maxHp: this.pilgrim.stats.maxHp, focus: this.pilgrim.mana, maxFocus: this.pilgrim.stats.maxMana, x: this.playerPos.x, z: this.playerPos.z, doing: { ...this.asFighter.doing }, dead: this.pilgrim.dead, lag: this.lagLeft, perfects: this.perfectCount } : null,
        ledgers: this.duel ? { player: this.duel.ledgers.player.rows(), rival: this.duel.ledgers.rival.rows() } : null,
        defence: this.duel ? { player: { ...count(this.duel.ledgers.player) }, rival: { ...count(this.duel.ledgers.rival) } } : null,
        summary: this.lastSummary,
      }),
      /** #210: the same round once more, both fresh and in their corners. */
      fresh: (): void => {
        const { duel } = this;
        if (!duel) return;
        this.beginRound();
        duel.phase = 'fight';
        duel.clock = 0;
      },
      /** The rival's own Cleave (#257). */
      slash: () => this.rival?.debugSlash() ?? null,
      /** Tell the rival: stand still (`idle`), or press one skill now. */
      force: (what: { idle?: boolean; drill?: 'stand' | 'sidestep' | 'dodge'; press?: LoadoutArt; hold?: number; cleave?: boolean; evade?: boolean; lag?: boolean; at?: { x: number; z: number } }): boolean => {
        const { rival } = this;
        if (!rival || !this.duel) return false;
        if (what.idle !== undefined) rival.standsBy = what.idle;
        if (what.drill) rival.drill = what.drill;
        if (what.cleave) rival.debugFillGauge();
        if (what.lag) this.asFighter.outpaced();
        if (what.evade) rival.forcedEvade = true;
        if (what.press) rival.forced = { art: what.press, hold: what.hold ?? 0.05 };
        if (what.at) rival.asFighter.moved(what.at.x - rival.asFighter.pos.x, what.at.z - rival.asFighter.pos.z);
        return true;
      },
      /** The player's side played by a script: called every frame of a fight, returns what it wants. */
      pilot: (play: ((view: unknown) => Partial<Intent> | null) | null) => {
        this.pilot = play;
        if (!play) this.letGo();
      },
    };
  }

  /** Before the player moves: what a pilot wants instead of the keys. */
  protected flyPilot(dt: number): void {
    const { pilot, duel, pilgrim, rival } = this;
    if (!pilot || !duel || !pilgrim || !rival) return;
    this.driven = true;
    const idle: Intent = { moveX: 0, moveZ: 0, walk: false, aimX: rival.asFighter.pos.x, aimZ: rival.asFighter.pos.z, basic: false, evade: false, evadeX: 0, evadeZ: 0, press: null, hold: 0 };
    const want = duel.phase === 'fight' && !pilgrim.dead ? pilot({
      x: this.playerPos.x, z: this.playerPos.z, hp: pilgrim.hp / pilgrim.stats.maxHp, busy: this.occupied, basicReady: pilgrim.cooldowns.bolt <= 0, basicReach: this.basicReach(), evadeReady: this.dashCooldown <= 0, aloft: this.airborne, landed: this.justLanded,
      ready: pilgrim.loadout.filter((art): art is LoadoutArt => art !== null && this.canPress(art)),
      foe: { x: rival.asFighter.pos.x, z: rival.asFighter.pos.z, facing: rival.asFighter.facing, doing: rival.asFighter.doing },
    }) : null;
    this.drive({ ...idle, ...want }, dt);
  }
}

const count = (l: { perfect: number; defended: number; taken: number; caughtOpen: number; damage: number }) => ({ perfect: l.perfect, defended: l.defended, taken: l.taken, caughtOpen: l.caughtOpen, damage: l.damage });
