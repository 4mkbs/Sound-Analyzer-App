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

/**
 * Float FFT data for raw samples, in the format of AnalyserNode's
 * getFloatFrequencyData: Blackman window, scaled by 1/N, in dB.
 * Returns a function that reads `fftSize` samples and reuses its output array.
 */
export function createSpectrum(fftSize) {
  const re = new Float64Array(fftSize);
  const im = new Float64Array(fftSize);
  const bins = new Float32Array(fftSize / 2);
  const bits = Math.log2(fftSize);
  const window = new Float64Array(fftSize);
  const reversed = new Uint32Array(fftSize);
  const cos = new Float64Array(fftSize / 2);
  const sin = new Float64Array(fftSize / 2);

  for (let i = 0; i < fftSize; i++) {
    const phase = (2 * Math.PI * i) / fftSize;
    window[i] = 0.42 - 0.5 * Math.cos(phase) + 0.08 * Math.cos(2 * phase);
    reversed[i] = (reversed[i >> 1] >> 1) | ((i & 1) << (bits - 1));
    if (i < fftSize / 2) {
      cos[i] = Math.cos(phase);
      sin[i] = Math.sin(phase);
    }
  }

  return (samples) => {
    for (let i = 0; i < fftSize; i++) {
      re[reversed[i]] = samples[i] * window[i];
    }
    im.fill(0);

    for (let half = 1; half < fftSize; half *= 2) {
      const stride = fftSize / (2 * half);
      for (let start = 0; start < fftSize; start += 2 * half) {
        for (let k = 0; k < half; k++) {
          const a = start + k;
          const b = a + half;
          const wr = cos[k * stride];
          const wi = -sin[k * stride];
          const tr = re[b] * wr - im[b] * wi;
          const ti = re[b] * wi + im[b] * wr;
          re[b] = re[a] - tr;
          im[b] = im[a] - ti;
          re[a] += tr;
          im[a] += ti;
        }
      }
    }

    for (let k = 0; k < bins.length; k++) {
      const power = (re[k] * re[k] + im[k] * im[k]) / (fftSize * fftSize);
      bins[k] = 10 * Math.log10(Math.max(power, 1e-24));
    }
    return bins;
  };
}

/** A-weighted levels of logarithmic bands, as { hz, db }. */
export function readBands(binsDb, weights, bands) {
  return bands.map(({ center, start, end }) => ({
    hz: center,
    db: energyToDb(weightedEnergy(binsDb, weights, start, end)),
  }));
}

/**
 * Turns microphone buffers of any length into level measurements.
 * Calls onLevel(energy, seconds, getBands) for every half window of audio, so
 * timing follows the sample count and not when buffers happen to arrive.
 */
export function createPcmAnalyser({
  sampleRate,
  bandCount,
  fMin,
  fMax,
  levelSize = 2048,
  spectrumSize = 8192,
  onLevel,
}) {
  const hop = levelSize / 2;
  const levelSpectrum = createSpectrum(levelSize);
  const levelWeights = createBinWeights(levelSize / 2, sampleRate);
  const bandSpectrum = createSpectrum(spectrumSize);
  const bandWeights = createBinWeights(spectrumSize / 2, sampleRate);
  const bands = createLogBands(bandCount, fMin, fMax, spectrumSize / 2, sampleRate);

  const history = new Float32Array(spectrumSize); // newest samples at the end
  let pending = 0;
  let received = 0;

  const getBands = () => readBands(bandSpectrum(history), bandWeights, bands);

  return (samples) => {
    let offset = 0;
    while (offset < samples.length) {
      const count = Math.min(hop - pending, samples.length - offset);
      history.copyWithin(0, count);
      history.set(samples.subarray(offset, offset + count), spectrumSize - count);
      offset += count;
      pending += count;
      received += count;
      if (pending < hop) continue;

      pending = 0;
      // The first window would be half empty and read too low
      if (received < levelSize) continue;
      const bins = levelSpectrum(history.subarray(spectrumSize - levelSize));
      onLevel(weightedEnergy(bins, levelWeights), hop / sampleRate, getBands);
    }
  };
}
