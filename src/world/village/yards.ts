/**
 * Emberwick's yards (#128), in metres from the well: a path to every door,
 * and what the folk keep behind and beside their houses. Pure data: the
 * terrain wears the paths in, the grass and the scatter stay off them, and
 * `Places` lays the stones and stands the rest.
 */
export const YARD_PATHS: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
  // Doors on the street.
  [[-24.4, -7.8], [-23.9, -5], [-24.3, -1.2]],
  [[-14.3, -8.3], [-14.8, -5], [-14.2, -1.2]],
  [[-23.8, 8.5], [-23.2, 5], [-23.9, 1.2]],
  [[-13.5, 9.9], [-13, 5.4], [-13.7, 1.2]],
  [[-0.7, 11.3], [-1.4, 7], [-0.5, 2.6]],
  [[11.4, 10.7], [11.9, 6], [11.2, 1.2]],
  [[27.2, 9.5], [26.5, 5.4], [27.3, 1.2]],
  // The inn and the chapel.
  [[0.8, -11], [0.2, -7], [0, -2.6]],
  [[21.6, -9.5], [18.4, -6.4], [15.4, -1.3]],
  // The back lane and its doors.
  [[-26.2, -25.5], [-25.6, -22.6], [-20.6, -21.6], [-12, -21.9], [-3, -22.6], [6, -22.4], [15.6, -21.8]],
  [[-8.4, -25.8], [-8.8, -22.2]],
  [[15.7, -24.3], [15.4, -21.8], [16.6, -12], [16, -4], [15.4, -1.3]],
  [[-20.6, -21.6], [-20.2, -12], [-20.4, -1.2]],
  // South: between the houses to the cottage behind.
  [[-2.7, 27.3], [-4.4, 23.4], [-6.3, 18], [-6.2, 9], [-5.6, 1.6]],
  // The windmill.
  [[27.2, 29.4], [22.4, 22], [20, 14], [19.6, 1.3]],
];

/** What stands there: x, z, yaw. */
export const YARD_THINGS: Readonly<Record<string, ReadonlyArray<readonly [number, number, number]>>> = {
  'garden-a': [[-18.2, 14.6, 0.05], [6.4, 17.4, 0.12], [3.4, -29.6, 0.2], [33.4, 15.4, -0.3]],
  'garden-b': [[-32.4, -11, 1.5], [-17.6, -28.8, -0.08], [6.2, 31.6, 0.35], [23.6, -27.4, 0.1]],
  laundry: [[-17.6, 20.2, 0.25], [4.6, 24.2, -0.3], [-1.8, -33.4, 0.1], [36.4, -6.6, 0.5]],
  bench: [[-3.5, -3.7, 0.76], [3.9, 3.5, -2.3], [-4.2, 3.9, 2.3], [-18.4, -4.6, 0], [31.5, -4.8, 0.2]],
  hay: [[23.2, 28.6, 0.8], [-34.6, 14.2, 2.2], [32.8, 26.4, -0.5]],
};
