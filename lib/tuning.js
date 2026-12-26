// Strings from low to high, as [note, octave, Hz] with A4 = 440 Hz
export const INSTRUMENTS = {
  Guitar: [["E", 2, 82.41], ["A", 2, 110], ["D", 3, 146.83], ["G", 3, 196], ["B", 3, 246.94], ["E", 4, 329.63]],
  Ukulele: [["G", 4, 392], ["C", 4, 261.63], ["E", 4, 329.63], ["A", 4, 440]],
  Violin: [["G", 3, 196], ["D", 4, 293.66], ["A", 4, 440], ["E", 5, 659.26]],
};

export const centsFrom = (hz, target) => 1200 * Math.log2(hz / target);

/** The string closest to `hz`, and how far off it is in cents. */
export function nearestString(instrument, hz) {
  const distances = INSTRUMENTS[instrument].map(([, , target]) => centsFrom(hz, target));
  const index = distances.reduce(
    (best, cents, i) => (Math.abs(cents) < Math.abs(distances[best]) ? i : best),
    0
  );
  return { index, cents: Math.round(distances[index]) };
}
