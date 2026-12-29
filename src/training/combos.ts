/**
 * #210: what each playstyle can string together: the keys in their order, why it
 * connects, and how the other side gets out of it. Shown in the Training Grounds
 * and measured by `npm run combos:check`; the table is in `docs/COMBAT_DESIGN.md`.
 */
import type { LoadoutArt } from '../game/loadout';

export interface Combo {
  name: string;
  /** `basic` is a plain attack. */
  keys: readonly (LoadoutArt | 'basic')[];
  /** What makes it connect. */
  why: string;
  /** What the other one can do about it. */
  out: string;
}

export const COMBOS: Readonly<Record<string, readonly Combo[]>> = {
  noon: [
    { name: 'Set it all off', keys: ['sunrend', 'faultline', 'cinderquake'], why: 'The fault throws them up over ground that burns.', out: 'Step off the line of the fault; leave the fire before the axe comes down.' },
    { name: 'Noon falls', keys: ['faultline', 'sunfall', 'basic'], why: 'Whoever the fault lifted comes down under the axe.', out: 'Evade as the shadow reaches you: Sunfall hangs a moment at the top.' },
  ],
  thunder: [
    { name: 'Down as lightning', keys: ['skyward', 'thunderstep', 'skyclap', 'silence'], why: 'Thunderstep stuns, and the charge it leaves makes Silence hit harder.', out: 'Evade or guard the first dash: without it nothing is stunned.' },
    { name: 'Through and through', keys: ['flashcut', 'basic', 'thunderstep', 'silence'], why: 'In with one long step, back through them with the next.', out: 'Flashcut opens a moment after it has passed: guard then.' },
  ],
  current: [
    { name: 'Into the whirlpool', keys: ['tide6', 'tide8', 'tide10'], why: 'The whirlpool holds them under the waterfall.', out: 'Dash out of the pull before the basin lands.' },
    { name: 'Drop and wheel', keys: ['tide7', 'basic', 'tide6', 'tide10'], why: 'The thrust gets in, the whirlpool keeps them there for the dragon.', out: 'Sidestep the thrust; it is one narrow line. The dragon can be guarded.' },
  ],
  rainspear: [
    { name: 'The whole pool', keys: ['undertow', 'icicle', 'skybolt'], why: 'Hauled in, frozen, and the bolt finds them standing in the wet.', out: 'Parry or sidestep the haul: everything after it needs you close.' },
    { name: 'A thousand after', keys: ['undertow', 'stormlance', 'stormpoints'], why: 'Wet, struck, and still in reach of the point.', out: 'Get behind them: the thrusts turn slowly.' },
  ],
  plain: [
    { name: 'Written and sealed', keys: ['zoltraak', 'zoltraak', 'zoltraak', 'zolring', 'zolrain'], why: 'Three runes hold the feet, and Skyfall finds them there.', out: 'You can still guard while rooted; Mirror and Parry answer all of it.' },
    { name: 'Five runes', keys: ['zoltrain', 'zoltraak', 'zoltraak', 'zoltraak', 'zolring'], why: 'A Barrage that lands writes most of the runes at once.', out: 'Leave the fan sideways: only its middle hits often.' },
  ],
  infinite: [
    { name: 'The heap', keys: ['chains', 'gravity', 'recoil'], why: 'Bound first, then drawn, then blown away.', out: 'Sidestep the chains; they show where they come from.' },
    { name: 'Keep away', keys: ['recoil', 'chains', 'gravity'], why: 'Blown back, struck in the air, and bound where they land.', out: 'Come back in at once: the hands are empty after it.' },
  ],
  wildfire: [
    { name: 'Firestorm', keys: ['wildfire', 'cyclone', 'starfall'], why: 'The wind takes up the fire and holds them in it.', out: 'Go through the thin edge of the fire early.' },
    { name: 'Lit and burnt', keys: ['starfall', 'cannon', 'basic'], why: 'The star marks the place, the beam follows whoever leaves it.', out: 'Close in: the cannon turns slowly and its caster stands still.' },
  ],
  winter: [
    { name: 'Winter comes', keys: ['rainfall', 'frostbreak', 'frostbreak', 'icespears'], why: 'Soaked, frozen where they stand, burst with the ice.', out: 'Leave the rain before the lane of ice; dry feet do not freeze.' },
    { name: 'Held under', keys: ['waterprison', 'icespears', 'frostbreak'], why: 'The prison holds one still for the spears and for the lane of ice.', out: 'The prison breaks with the first hard blow: it is one hit, not three.' },
  ],
  oath: [
    { name: 'Judgement', keys: ['shieldrush', 'verdict', 'sunder'], why: 'The rush carries them, the sword pins them for Sunder.', out: 'Evade sideways as the shield comes; it does not turn.' },
    { name: 'The bell', keys: ['toll', 'verdict', 'sunder'], why: 'The ring stuns them, the sword keeps them there, and Sunder has all the time it needs.', out: 'Toll is slow: leave the ring when the shield goes up, or jump.' },
  ],
  thrownsun: [
    { name: 'There and back', keys: ['sunwheel', 'basic', 'verdict', 'sunder'], why: 'It strikes twice, and carries them to you on its way home.', out: 'Go in while the shield is away: there is no parry then.' },
    { name: 'Broken open', keys: ['sunwheel', 'verdict', 'stonebreaker'], why: 'Struck, pinned, and in reach of both hands.', out: 'Step aside of its line both times; it bends the same way.' },
  ],
  thousand: [
    { name: 'Full tempo', keys: ['swallow', 'swallow', 'swallow', 'crescendo'], why: 'Every dash that lands opens the next, and all of it feeds the last.', out: 'One evade ends the chain: a miss takes the next dash and the tempo.' },
    { name: 'The cuts you left', keys: ['wake', 'thunderstep', 'crescendo'], why: 'The hanging cuts slow them, the stun keeps them there.', out: 'Do not stand where the dash went through.' },
  ],
  skyhunter: [
    { name: 'All home', keys: ['arrowfall', 'fivefold', 'homeward'], why: 'Eleven arrows stand behind them, and all come back at once.', out: 'Stand beside the archer’s line: they fly straight home.' },
    { name: 'Not so close', keys: ['partingshot', 'longshot', 'basic'], why: 'Thrown back to where the long shot is at its best.', out: 'Come in again at once; the bow has one leap.' },
  ],
};
