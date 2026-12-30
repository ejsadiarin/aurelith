import { kingdomChart, type HeightGrid, type KingdomChart } from './kingdomChart';

/** The plan of Caldrath takes about a quarter of a second to lay out: on another core it costs no frame (#265). */
self.onmessage = (event: MessageEvent<HeightGrid>) => {
  const chart: KingdomChart = kingdomChart(event.data);
  (self as unknown as Worker).postMessage(chart);
};
