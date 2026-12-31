import { gridOf, kingdomChart, type Survey } from './kingdomChart';
import { makeFields, paintGround, sampleWorld } from './paint';
import { SHEETS, sizeOf } from './sheets';

/**
 * A quarter of a million heights, the plan of Caldrath and the painted ground (#265, #274): on another core they cost no frame, and in a busy
 * game the small map no longer waits for what the picture leaves over.
 */
self.onmessage = () => {
  const fields = makeFields(SHEETS.kingdom);
  for (const _ of sampleWorld(fields)) void _;
  const { height, coast, tint, sheet } = fields;
  const [w, h] = sizeOf(sheet);
  const ground = new Uint8ClampedArray(w * h * 4);
  for (const _ of paintGround(fields, ground, w, h, sheet.x0, sheet.z0, 1 / sheet.ppm)) void _;
  const survey: Survey = { chart: kingdomChart(gridOf(fields)), land: { height, coast, tint }, ground };
  (self as unknown as Worker).postMessage(survey, [height.buffer, coast.buffer, tint.buffer, ground.buffer] as ArrayBuffer[]);
};
