// Sound level maths, kept free of React and Web Audio so it can be unit tested.
//
// Levels are in dBFS, where 0 dBFS is a mean square of 1 (a full-scale sine is
// -3.01 dBFS). Add a calibration offset to show an approximate sound level.

const TAU_FAST = 0.125; // IEC "Fast" time constant, seconds
const SILENCE_ENERGY = 1e-12; // -120 dBFS

// AnalyserNode applies a Blackman window before its FFT. This is the mean of
// the squared window, which is the power that the window removes.
const BLACKMAN_POWER = 0.42 ** 2 + 0.5 ** 2 / 2 + 0.08 ** 2 / 2;

export function dbToEnergy(db) {
  return Math.pow(10, db / 10);
}

export function energyToDb(energy) {
  return 10 * Math.log10(Math.max(energy, SILENCE_ENERGY));
}

/** A-weighting in dB, 0 dB at 1 kHz. */
export function aWeightingDb(f) {
  if (f <= 0) return -Infinity;
  const f2 = f * f;
  const num = 12194 ** 2 * f2 * f2;
  const den =
    (f2 + 20.6 ** 2) *
    Math.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)) *
    (f2 + 12194 ** 2);
  return 20 * Math.log10(num / den) + 2.0;
}

/** A-weighting as an energy factor for every FFT bin. Compute once per stream. */
export function createBinWeights(binCount, sampleRate) {
  const fftSize = binCount * 2;
  return Float64Array.from({ length: binCount }, (_, i) =>
    dbToEnergy(aWeightingDb((i * sampleRate) / fftSize))
  );
}

/** Logarithmic bands as { center, start, end } with bin range [start, end). */
export function createLogBands(count, fMin, fMax, binCount, sampleRate) {
  const binWidth = sampleRate / (binCount * 2);
  const top = Math.min(fMax, sampleRate / 2);
  const edge = (i) => fMin * Math.pow(top / fMin, i / count);
  return Array.from({ length: count }, (_, i) => ({
    center: Math.sqrt(edge(i) * edge(i + 1)),
    start: Math.min(binCount, Math.ceil(edge(i) / binWidth)),
    end: Math.min(binCount, Math.ceil(edge(i + 1) / binWidth)),
  }));
}

/**
 * A-weighted mean-square energy of a bin range.
 * `binsDb` comes from AnalyserNode.getFloatFrequencyData with smoothing 0.
 */
export function weightedEnergy(binsDb, weights, start = 0, end = binsDb.length) {
  let sum = 0;
  for (let i = start; i < end; i++) {
    sum += dbToEnergy(binsDb[i]) * weights[i];
  }
  // x2: the analyser returns only the positive half of the spectrum
  return (2 * sum) / BLACKMAN_POWER;
}

/** Tracks the Fast time-weighted level and the running average (Leq). */
export function createLevelMeter() {
  let fastEnergy = 0;
  let totalEnergy = 0;
  let totalTime = 0;

  return {
    add(energy, dt) {
      fastEnergy += (1 - Math.exp(-dt / TAU_FAST)) * (energy - fastEnergy);
      totalEnergy += energy * dt;
      totalTime += dt;
      return {
        fast: energyToDb(fastEnergy),
        average: energyToDb(totalEnergy / totalTime),
      };
    },
  };
}
