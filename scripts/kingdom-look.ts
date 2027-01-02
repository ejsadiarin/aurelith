/**
 * The kingdom's grey plan in pictures and as one walk (#264): npx tsx scripts/kingdom-look.ts → .shots/kingdom/
 * SMOKE_URL= a server that runs · ROYAL=ribs|crown|perch · FILM=1 also walks from the road to the royal castle.
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { HARBOUR } from '../src/world/kingdom/harbour';
import { KINGDOM, kingdomPlan, SHOPS } from '../src/world/kingdom/plan';
import { captureErrors, closeBrowser, debug, launchChromium, openGame, startPreview, waitForPlaying } from './lib/harness';

const royal = process.env.ROYAL ?? 'built';
type P = [number, number, number];
const c = KINGDOM.capital;
const far = Math.hypot(KINGDOM.view.x - c.x, KINGDOM.view.z - c.z);
const [AX, AZ] = [(KINGDOM.view.x - c.x) / far, (KINGDOM.view.z - c.z) / far];
/** `f` metres from the castle toward the gate, `s` beside that line, at height y. */
const on = (f: number, s: number, y: number): P => [c.x + AX * f - AZ * s, y, c.z + AZ * f + AX * s];
/** In the academy: `f` metres from its yard's middle toward the castle, `q` beside that line. */
const school = (f: number, q: number, y: number): P => {
  const [cx, , cz] = on(-172, -286, 0);
  const long = Math.hypot(c.x - cx, c.z - cz);
  const [ux, uz] = [(c.x - cx) / long, (c.z - cz) / long];
  return [cx + ux * f - uz * q, y, cz + uz * f + ux * q];
};
const arena = (f: number, q: number, y: number): P => {
  const [cx, , cz] = on(228, -270, 0);
  const long = Math.hypot(c.x - cx, c.z - cz);
  const [ux, uz] = [(c.x - cx) / long, (c.z - cz) / long];
  return [cx + ux * f - uz * q, y, cz + uz * f + ux * q];
};
/** Before a shop of the market: `u` metres beside the middle of its front (from the street: to the right), `v` before it. */
const shop = (trade: string, u: number, v: number, y: number): P => {
  const { side, turn } = SHOPS.find((s) => s.trade === trade)!;
  const a = (turn * Math.PI) / 180;
  const [f, s] = [Math.sin(a), side * Math.cos(a)];
  return on(330 + f * (47 - v) - s * u, s * (47 - v) + f * u, y);
};
const planned = kingdomPlan(() => KINGDOM.capital.level, 'built').city;
/** Before the thing of that name nearest to the great market: metres before it, to its side, up; looking at it `at` metres up. */
const before = (name: string, far_: number, side: number, up: number, at_: number, skip = 0): [P, P] => {
  const [mx, , mz] = on(330, 0, 0);
  const [s] = planned.filter((q) => q.name === name).sort((a, b) => Math.hypot(a.x - mx, a.z - mz) - Math.hypot(b.x - mx, b.z - mz)).slice(skip);
  if (!s) throw new Error(`no ${name}`);
  const [fx, fz] = [Math.sin(s.yaw), Math.cos(s.yaw)];
  const y = Math.hypot(s.x - c.x, s.z - c.z) < 262 ? KINGDOM.capital.innerLevel : KINGDOM.capital.level;
  return [[s.x + fx * far_ + fz * side, y + up, s.z + fz * far_ - fx * side], [s.x, y + at_, s.z]];
};
/** In the harbour town: from its middle, `z` toward the sea. */
const port = (dx: number, dz: number, y: number): P => [HARBOUR.x + dx, y, HARBOUR.z + dz];
/** `r` metres from the castle, `deg` round it from the great way: true streets, stairs, the straight road (#280). */
const at = (r: number, deg: number, y: number): P => on(Math.cos((deg * Math.PI) / 180) * r, Math.sin((deg * Math.PI) / 180) * r, y);
const POSES: Array<[string, P, P]> = [
  // The sign of rank on the banners (#283).
  ['r-standard-blue', ...before('cd-standard-2', 7, 8, 5.5, 7.5)],
  ['r-standard-red', ...before('cd-standard-4', 7, -8, 5.5, 7.5, 2)],
  ['r-standard-black', ...before('cd-standard-5', 7, -8, 5.5, 7.5)],
  ['w-road-river', on(940, 2, 9), on(0, 0, 70)],
  ['w-road-mid', on(800, 3, 13.6), on(0, 0, 80)],
  ['w-road-place', on(684, 2, 18.2), on(0, 0, 90)],
  ['w-road-back', on(560, 2, 19), on(900, 0, 8)],
  ['w-stair-great', on(302, 3, 18.4), on(240, 0, 30)],
  ['w-stair-great-down', on(250, 3, 26.4), on(330, 0, 17)],
  ['w-stair-lane', at(292, 15.5, 18.2), at(255, 15, 23)],
  ['w-stair-lane-down', at(250, 45, 26), at(300, 45, 17)],
  ['w-stair-side', at(284, 30, 19), at(262, 38, 21)],
  ['w-ring-325', at(326, 30, 18), at(325, 42, 18)],
  ['w-ring-365', at(366, -40, 18), at(365, -52, 18)],
  ['w-ring-285', at(286, 60, 18), at(285, 72, 18)],
  ['w-ring-246', at(247, -60, 26), at(246, -74, 26)],
  ['w-nobles', at(169, 60, 26), at(168, 76, 26)],
  ['w-lawn', at(345, 52, 18), at(350, 58, 16.4)],
  ['w-feet', on(338, 0, 16.7), on(330, 0, 16.3)],
  ['w-air', on(520, 300, 210), on(180, 0, 16)],
  ...(['a', 'b', 'c', 'd', 'e', 'f'] as const).map((k): [string, P, P] => [`40-stall-${k}`, ...before(`cd-stall-${k}`, 2.9, 0.5, 2.0, 1.25)]),
  ...(['a', 'c', 'd', 'e', 'f', 'g', 'h'] as const).map((k): [string, P, P] => [`41-tree-${k}`, ...before(`cd-tree-${k}`, k === 'f' ? 17 : 12, 3, 3, k === 'c' || k === 'h' || k === 'g' ? 3 : 5)]),
  ...(['e', 'f', 'g', 'h'] as const).map((k): [string, P, P] => [`42-house-${k}`, ...before(`cd-common-${k}`, 15, 5, 4, 4.5)]),
  ['44-cherry-1', ...before('cd-tree-c', 9, 2, 2.2, 3, 1)],
  ['44-cherry-2', ...before('cd-tree-c', 9, -3, 2.2, 3, 3)],
  ['44-cherry-3', ...before('cd-tree-h', 9, 2, 2.2, 3, 1)],
  ['44-cherry-4', ...before('cd-tree-h', 9, -2, 2.2, 3, 2)],
  ['44-arch-1', on(296, 0, 24), on(262, 6, 26)],
  ['44-lamp', ...before('cd-lamp', 2.6, 0.6, 3.3, 3.2)],
  ['44-wares', ...before('cd-yard-wares', 2.8, 0.6, 1.9, 0.5)],
  ['44-seat', ...before('cd-yard-seat', 3.4, 1.2, 1.7, 0.5)],
  ['43-seats', on(330, 0, 19.2), on(330, -14, 17)],
  ['43-street', on(300, 60, 24), on(262, 82, 22)],
  ['01-bridge', [-496, 11, 564], [-760, 22, 558]],
  ['02-hall', [-773, 10, 562], [-868, 20, 559]],
  ['03-first-view', on(673, 0, 57.4), on(0, 0, 88)],
  ['02-out-of-the-hall', [-869, 21, 562], on(0, 0, 110)],
  ['04-up-to-the-lookout', on(850, 5, 27), on(640, 0, 60)],
  ['04-kings-road', on(850, 5, 8.6), on(0, 0, 110)],
  ['05-city-gate', on(530, -5, 32), on(300, 0, 50)],
  ['06-market', on(368, 9, 20), on(0, 0, 115)],
  ['07-five-ranks', on(212, 5, 29), on(0, 0, 120)],
  ['08-royal-castle', on(170, 75, 62), on(0, 0, 112)],
  ['09-from-the-castle', on(56, 6, 64), on(700, 0, 0)],
  ['10-the-lists', on(262, -330, 46), on(215, -245, 16)],
  ['15-moat', on(272, 44, 40), on(196, -40, 22)],
  ['17-bridge', on(226, 42, 27), on(230, 0, 22)],
  ['17-moat-low', on(229, 30, 21.2), on(229, -4, 21.8)],
  ['26-stair-foot', on(178, 4, 26), on(110, -2, 42)],
  ['26-stair-side', on(166, -14, 27.5), on(120, 12, 40)],
  ['50-road-knight', on(843, 3, 28), on(831, 15, 27.5)],
  ['51-giant-left', on(505, -20, 26), on(456, -42, 39)],
  ['52-giant-right', on(480, 30, 50), on(456, 42, 53)],
  ['53-ranks', on(222, 3, 27), on(160, 0, 38)],
  ['54-fountain', on(346, -2, 19), on(330, -14, 19)],
  ['55-rank-1', on(903, 4.5, 16), on(894, 15, 19.2)],
  ['55-rank-2', on(840, 4.5, 31), on(831, 15, 34.2)],
  ['55-rank-3', on(778, 4.5, 43), on(769, 15, 46.2)],
  ['55-rank-4', on(716, 4.5, 53), on(707, 15, 56.2)],
  ['55-rank-5', on(536, 4.5, 30), on(527, 15, 33.2)],
  ['60-school-front', school(75, -20, 38), school(-20, 0, 44)],
  ['61-school-gate', school(40, 0, 19.2), school(-40, -4, 32)],
  ['62-oath-wall', school(6, -10, 19), school(-24, -32, 22)],
  ['63-training-hall', school(-20, 92, 19.2), school(-60, 98, 21.5)],
  ['64-school-air', school(150, 105, 128), school(-20, 0, 18)],
  ['65-school-back', school(-20, -160, 90), school(-30, 0, 40)],
  ['66-park', school(-30, 26, 20), school(-46, -8, 44)],
  ['67-riding-front', school(-35.6, -98.5, 19.4), school(-45, -86.5, 24.5)],
  ['67-riding-air', school(-35.8, -79, 21.6), school(-46, -91, 26)],
  ['67-riding-door', school(-36, -89, 19.4), school(-60, -89, 22)],
  ['67-riding-in', school(-46.5, -84, 19.6), school(-66, -91, 20.6)],
  ['67-riding-back', school(-67, -96, 19.8), school(-48, -87, 20.4)],
  ['67-riding-rack', school(-52, -88, 19.3), school(-47, -99, 18.2)],
  ['67-riding-gallery', school(-70, -97, 23.6), school(-52, -86, 19.5)],
  ['68-stable-lane', school(-40, -103.6, 19.4), school(-64, -107, 19.6)],
  ['68-stable-gable', school(-38, -106, 19.2), school(-43, -111, 21)],
  ['68-stable-in', school(-51.5, -107.8, 19.3), school(-58, -110.4, 18.9)],
  ['69-dorm-lane', school(6, -97, 19.4), school(34, -100.5, 21.5)],
  ['69-dorm-lane-back', school(44, -95.5, 19.4), school(14, -100, 21.5)],
  ['69-dorm-walk', school(13.5, -103, 19.2), school(30, -103.4, 19)],
  ['69-dorm-room', school(21.3, -105.2, 19.5), school(29.5, -112, 18.9)],
  ['69-dorm-room-out', school(22, -112.4, 19.5), school(30, -104, 18.8)],
  ['69-reading', school(0.5, -104, 19.4), school(-7, -108.5, 18.3)],
  ['70-stadium-air', arena(135, 95, 105), arena(-6, 0, 18)],
  ['71-stadium-sand', arena(-8, 34, 19.2), arena(8, -20, 32)],
  ['72-stadium-gate', arena(4, -101, 19), arena(0, -74, 39)],
  ['73-stadium-seats', arena(-44, 14, 33), arena(20, -10, 28)],
  ['74-stadium-shops', arena(68, 46, 19.6), arena(74, 20, 21)],
  ['75-stadium-front', arena(150, 40, 66), arena(20, -6, 34)],
  ['76-armoury', arena(50, -46, 21), arena(62.2, -56, 20.4)],
  ['77-feast', arena(59, -31, 19.4), arena(71.3, -35, 20.4)],
  ...SHOPS.flatMap(({ trade }): Array<[string, P, P]> => [
    [`45-shop-${trade}`, shop(trade, 3.4, 12.5, 18), shop(trade, 0.4, 0, 19.4)],
    [`45-shop-${trade}-near`, shop(trade, -2.6, 6.4, 17.9), shop(trade, 1.6, 0, 18.1)],
  ]),
  ['45-shops-over', on(344, 0, 24), on(306, -30, 17.5)],
  ['45-shops-over-right', on(312, -8, 20), on(336, 44, 18)],
  ['25-water-foot', on(343, -8.5, 17.6), on(332, -13.5, 17.6)],
  ['25-water-bowl', on(345, -9, 18.4), on(330, -14, 21.5)],
  ['24-floor-street', on(404, 1.4, 17.9), on(386, -2.5, 16.4)],
  ['24-floor-ring', on(350, 14, 18), on(332, 25, 16.2)],
  ['24-floor-bend', on(362, 4, 18.4), on(348, 14, 16)],
  ['24-floor-court', on(343, -4, 18), on(331, -11, 16.2)],
  ['20-street', on(409, 3.4, 18.1), on(372, -5, 21.5)],
  ['21-tavern', on(388, 7.5, 18.6), on(381, -12, 20.6)],
  ['22-common', on(398, -6, 18), on(389, 12, 20)],
  ['27-front-a', on(383, 5.5, 17.9), on(379.5, 12, 17.7)],
  ['27-front-b', on(398, 5, 18), on(394, 12, 17.8)],
  ['28-front-c', [-1553.7, 17.9, 517.3], [-1556.9, 17.2, 515.6]],
  ['28-front-b', [-1559.6, 17.9, 521.5], [-1562.1, 17.2, 519.0]],
  ['28-front-a', [-1580.6, 17.9, 522.6], [-1580.4, 17.2, 519.0]],
  ['28-tree', on(362, 8, 17.9), on(368.4, 14.5, 20.6)],
  ['28-tree-stair', on(158, -24, 27), on(134, -23, 34)],
  ['28-stall', on(337.2, 16.2, 17.9), on(341, 19.1, 17.1)],
  ['29-lawn-over', on(384, 44, 46), on(352, 52, 16)],
  ['29-lawn-over-left', on(384, -44, 46), on(340, -56, 16)],
  ['29-lawn-walk', on(366, 34, 18), on(352, 56, 17.6)],
  ['29-lawn-yard', on(281, 84, 25), on(293, 74, 20)],
  ['29-lawn-shops', on(351, -110, 26), on(366, -100, 19)],
  ['29-yard-over', on(262, 100, 62), on(292, 72, 16)],
  ['29-castle-pane', on(188, 40, 30), on(208, 14, 38)],
  ['29-school-pane', school(6, 12, 20), school(-20, 0, 26)],
  ['23-stones', on(397, 1.5, 17.6), on(389, 9, 16.2)],
  ['30-castle-front', on(152, 3, 27), on(0, 0, 104)],
  ['31-castle-side', on(125, 128, 72), on(-4, 0, 98)],
  ['32-gate', on(66, 10, 60.4), on(20, 0, 76)],
  ['80-royal-gate', on(31, 0, 60.6), on(0, 0, 66)],
  ['81-royal-hall', on(19, 1.5, 61.5), on(-10, 0, 67)],
  ['82-dragon', on(4, 5.5, 60.6), on(-12, 0, 65)],
  ['83-dragon-face', on(2, -5, 65), on(-9, 1, 68)],
  ['84-from-the-bed', on(-27, -11, 68), on(20, 0, 66)],
  ['85-hall-up', on(16, 9, 60.5), on(-10, -4, 88)],
  ['86-dragon-side', on(-9, 14.5, 63), on(-14, 0, 63)],
  ['87-court-up', on(-3, 11, 61), on(-20, -4, 96)],
  ['88-court-air', on(30, 34, 132), on(-15, 0, 62)],
  ['33-castle-far', on(330, 8, 21), on(0, 0, 80)],
  ['34-castle-back', on(-150, -120, 92), on(10, 0, 62)],
  ['40-ring-street', on(228, 228, 23), on(260, 180, 24)],
  ['41-nobles', on(92, 88, 31), on(60, 135, 30)],
  ['42-roofs', on(400, 90, 62), on(120, 0, 40)],
  ['90-gateway-far', [-432, 20, 588], [-620, 17, 558]],
  ['91-gateway-bank', [-530, 9, 640], [-600, 12, 558]],
  ['92-gateway-under', [-556, 3.4, 590], [-606, 6, 555]],
  ['93-gateway-air', [-470, 62, 660], [-660, 5, 560]],
  ['94-bridge-foot', [-484, 10, 566], [-560, 18, 558]],
  ['94-toll', [-493, 9.2, 557], [-500, 8.6, 551]],
  ['95-bridge-middle', [-585, 9.2, 563], [-760, 24, 559]],
  ['96-bridge-back', [-668, 9.4, 556], [-500, 15, 562]],
  ['97-hall-in', [-772, 9.4, 562], [-866, 24, 559]],
  ['97-hall-mid', [-806, 12.6, 563], [-866, 25, 559]],
  ['97-hall-up', [-822, 15.5, 565], [-842, 34, 556]],
  ['97-hall-out', [-862, 19.4, 563], [-770, 18, 559]],
  ['98-hall-west', [-926, 19, 577], [-866, 30, 558]],
  ['98-hall-roof', [-900, 78, 640], [-815, 30, 560]],
  ['98-hall-side', [-880, 26, 606], [-842, 26, 566]],
  ['36-stair-foot', on(108, 0, 43), on(80, -20, 52)],
  ['36-sill', on(71, 6, 57.5), on(56, -3, 59)],
    ['36-stair-up', on(97, -13, 47.4), on(56, -27, 60)],
  ['36-stair-top', on(50, -34, 63), on(62, -10, 59)],
  ['36-stair-way', on(57, -26.5, 60.4), on(38, -18, 61.5)],
  ['36-stair-far', on(190, -62, 50), on(60, -8, 66)],
  ['36-stair-side', on(104, -66, 52), on(76, -18, 50)],
  ['37-door', on(37, 5, 62), on(26, -7, 68)],
  ['37-door-near', on(32, -1, 61), on(25, -8, 62)],
  ['37-door-inside', on(10, 4, 61), on(24, -3, 68)],
  ['99-market-high', on(372, 30, 44), on(330, 0, 17)],
  ['99-seam-street', on(384, 6, 24), on(362, 0, 16)],
  ['99-seam-far', on(395, 0, 40), on(360, 6, 16)],
  ['99-seam-ring', on(338, 34, 24), on(322, 46, 16)],
  ['99-inlay', on(341, 2, 20), on(330, 0, 16)],
  ['99-market-low', on(360, 4, 17.8), on(330, 8, 16)],
  ['99-market-steep', on(346, 4, 30), on(338, 8, 16)],
  ['46-fountain', on(347, 3.4, 17.9), on(330, -13, 21.4)],
  ['46-fountain-near', on(339.5, -8.5, 17.9), on(331, -14, 18.6)],
  ['46-stair', on(181, 2.4, 25.9), on(110, 0, 45)],
  ['46-stair-foot', on(163, -3, 25.9), on(130, 3, 34)],
  ['46-stair-garden', on(138, 4.4, 33), on(118, 14, 38.4)],
  ['46-stair-down', on(82, 1.5, 53.6), on(150, 0, 30)],
  ['46-stair-side', on(196, -40, 50), on(108, 0, 41)],
  ['46-stair-people', on(106, -2, 46), on(90, -14, 49)],
  ['46-stair-top', on(76, 1.5, 55.8), on(30, 0, 72)],
  ['46-court', on(173, 27, 25.9), on(150, 34, 29.2)],
  ['46-court-near', on(161.5, 30.5, 25.8), on(150, 33.6, 29)],
  ['46-court-arcade', on(151.4, 43, 27.3), on(151.9, 30, 28)],
  ['46-court-square', on(196, 1, 26), on(148, 20, 34)],
  ['46-way-from-market', on(353, 2.2, 18.2), on(150, -2, 45)],
  ['11-from-the-air', on(760, 380, 330), on(0, 0, 40)],
  ['12-harbour', [-1590, 34, 1075], [-1880, 70, 560]],
  ['60-port-air', port(-70, 210, 46), port(12, 92, 2)],
  ['60-port-quay', port(-58, 113, 4.2), port(20, 112, 4)],
  ['60-port-market', port(-15, 108.5, 4), port(-32, 107, 3.4)],
  ['60-port-pier', port(6, 121, 4), port(8, 170, 3)],
  ['60-port-front', port(6, 152, 4.1), port(-4, 96, 6)],
  ['60-port-light', port(58, 106, 4.2), port(108, 137, 18)],
  ['60-port-dragon', port(118, 186, 12), port(108, 137, 24)],
  ['60-port-lane', port(5.4, 40, 6), port(6, 118, 4)],
  ['60-port-crane', port(20, 111, 4), port(35, 113, 5)],
  ['60-port-boats', port(-24, 121, 3.8), port(-44, 146, 1.6)],
  ['60-port-square', port(-13, 3, 6.4), port(8, 24, 6)],
  ['60-port-home', port(6, 162, 4.4), port(10, 300, 3)],
  ['60-port-shore', port(-150, 60, 26), port(-20, 96, 3)],
  ['13-quarry', [-2110, 74, -220], [-2000, 60, 300]],
  ['14-front', [-2560, 40, 470], [-2680, 24, 340]],
];
const WALK: P[] = [[-440, 13, 606], [-500, 10, 561], [-600, 9.6, 560], [-700, 9.6, 560], [-775, 10, 560], [-866, 19.8, 560], on(1000, 0, 19.8), on(966, 0, 8.6), on(800, 0, 10), on(500, 0, 19), on(330, 0, 19), on(290, 0, 19), on(256, 0, 27), on(214, 0, 27), on(160, 0, 27), on(64, 0, 61), on(52, 0, 61)];

const own = process.env.SMOKE_URL ? null : await startPreview(4346);
const browser = await launchChromium(false);
try {
  mkdirSync('.shots/kingdom', { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = captureErrors(page);
  await openGame(page, process.env.SMOKE_URL ?? own!.url, `play=1&sandbox=1&seed=5&debug=1&mute=1&royal=${royal}`);
  await waitForPlaying(page, { timeout: 180_000 });
  await page.addStyleTag({ content: 'body > *:not(#game-root), #game-root > *:not(canvas) { visibility: hidden !important; }' });
  await debug(page, "(() => { __a.settings.preset('high'); __a.settings.set('graphics.fpsCap', 0); })()");
  const cam = (e: P, l: P): Promise<unknown> => debug(page, `__a.camera({x:${e[0]},y:${e[1]},z:${e[2]}},{x:${l[0]},y:${l[1]},z:${l[2]}})`);
  // HOUR=20 for an evening
  const hour = process.env.HOUR;
  if (hour) await debug(page, `__a.mood.hour(${Number(hour)})`);
  // RAIN=1: a good while into it, everything wet
  if (process.env.RAIN) await debug(page, "__a.weather.set(1, true)");
  const only = process.env.ONLY?.split(',');
  for (const [name, eye, look] of POSES) {
    const back = Math.min(0.12, 8 / Math.hypot(look[0] - eye[0], look[2] - eye[2]));
    const [x, z] = name.startsWith('2') ? on(name.startsWith('20') ? 396 : 380, name.startsWith('20') ? 1 : name.startsWith('21') ? -8.3 : 9, 0).filter((_, i) => i !== 1) : [eye[0] - (look[0] - eye[0]) * back, eye[2] - (look[2] - eye[2]) * back];
    if (only && !only.some((o) => name.includes(o))) continue;
    await debug(page, `__a.teleport(${x}, ${z})`);
    await cam(eye, look);
    await page.waitForTimeout(2600);
    const s = await debug<{ fps: number; drawCalls: number }>(page, '__a.state()');
    console.log(`${name} ${s.fps.toFixed(0)} fps · ${s.drawCalls} draws`);
    await sharp(await page.screenshot({ type: 'png' })).jpeg({ quality: 88 }).toFile(`.shots/kingdom/${royal}-${name}${hour ? `-h${hour}` : ''}.jpg`);
  }
  if (process.env.FILM) {
    const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', '24', '-i', '-', '-c:v', 'libx264', '-crf', '24', '-pix_fmt', 'yuv420p', `.shots/kingdom/walk-${royal}-${process.env.PART ?? 'all'}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] });
    const run = [0];
    for (let i = 1; i < WALK.length; i++) run.push(run[i - 1] + Math.hypot(WALK[i][0] - WALK[i - 1][0], WALK[i][2] - WALK[i - 1][2]));
    const along = (d: number): P => {
      let k = 1;
      while (k < WALK.length - 1 && run[k] < d) k++;
      const t = Math.min(1, Math.max(0, (d - run[k - 1]) / (run[k] - run[k - 1])));
      return [0, 1, 2].map((c) => WALK[k - 1][c] + (WALK[k][c] - WALK[k - 1][c]) * t) as P;
    };
    const smooth = (d: number, r: number): P => [0, 1, 2].map((c) => [-1, -0.5, 0, 0.5, 1].reduce((sum, o) => sum + along(d + o * r)[c], 0) / 5) as P;
    let last = -1e9;
    const [from, to] = (process.env.PART ?? '0,1').split(',').map((v) => Number(v) * run[run.length - 1]);
    for (let d = from; d < to; d += 1.7) {
      if (d - last > 25) {
        const [x, , z] = along(Math.max(0, d - 6));
        await debug(page, `__a.teleport(${x}, ${z}, ${along(d)[1]})`);
        if (last < 0) await page.waitForTimeout(3000);
        last = d;
      }
      const [eye, look] = [smooth(d, 8), smooth(d + 38, 16)];
      await cam(eye, [look[0], look[1] + 5, look[2]]);
      const jpg = await page.screenshot({ type: 'jpeg', quality: 90 });
      if (!ff.stdin.write(jpg)) await new Promise((ok) => ff.stdin.once('drain', ok));
    }
    ff.stdin.end();
    await new Promise((ok) => ff.once('close', ok));
  }
  await page.context().close();
  if (errors.length) console.log('ERRORS', errors.slice(0, 3).join('\n').slice(0, 1200));
} finally {
  await closeBrowser(browser);
  await own?.stop();
}
process.exit(0);
